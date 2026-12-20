"""Test compact outputs and isolation from any real repository."""
import json
import unittest
from unittest.mock import patch

import benchmark
from retrieve import markdown, read_record, render, search


class EfficiencyTests(unittest.TestCase):
    def test_benchmark_is_in_memory_and_does_not_emit_evidence(self):
        with patch('retrieve.git', side_effect=AssertionError), \
                patch('builtins.open', side_effect=AssertionError), \
                patch('pathlib.Path.open', side_effect=AssertionError):
            report = benchmark.benchmark(counter=len)
        self.assertTrue(report['synthetic_only'])
        self.assertEqual(report['summary']['compact']['failures'], 0)
        self.assertNotIn('2030-06-15', json.dumps(report))
        for case in report['cases']:
            for mode in benchmark.MODES:
                item = case[mode]
                self.assertEqual(item['characters'], sum(s['tokens'] for s in item['stages']))
                self.assertEqual(len(item['stages']), item['calls'])
        self.assertEqual(report['summary']['batch']['failures'], 0)
        self.assertLess(report['summary']['batch']['median_chars'],
                        report['summary']['compact']['median_chars'])
        for case in report['cases']:
            self.assertEqual(case['compact']['records_read'], case['batch']['records_read'])
            self.assertEqual(case['compact']['warnings'], case['batch']['warnings'])
        stress = next(c for c in report['cases'] if c['case'] == 'linked history')
        self.assertLess(stress['compact']['characters'], stress['detailed']['characters'])
        self.assertIn('retry', [s['stage'] for s in stress['detailed']['stages']])

    def test_accepts_only_aggregate_instruction_sizes(self):
        with self.assertRaises(ValueError):
            benchmark.benchmark(instructions={'first': 'arbitrary text'})
        sizes = {'first': {'characters': 100, 'bytes': 120}, 'repeat': {'characters': 10, 'bytes': 10}}
        candidate = benchmark.benchmark(instructions=sizes)['cases'][0]['compact']
        self.assertEqual(candidate['with_instructions']['first']['bytes'], 120 + candidate['bytes'])
        self.assertEqual(candidate['with_instructions']['repeat']['calls'], 1 + candidate['calls'])

    def test_wrong_first_match_fails_even_with_right_answer_later(self):
        index = benchmark.synthetic()
        found = search(index, 'inspection approval', compact=True)
        found['matches'].reverse()
        with patch.object(benchmark, 'search', return_value=found):
            self.assertFalse(benchmark.measure(index, 'inspection approval', compact=True)['passed'])

    def test_ambiguous_titles_and_competing_evidence(self):
        index = benchmark.synthetic(conflict=True)
        result = search(index, 'dispatch schedule', compact=True)
        self.assertEqual(len(result['matches']), 2)
        self.assertTrue(result['matches'][1]['path'].endswith('exception.md'))
        self.assertNotIn('suspended', markdown(result))
        index['records']['another.md'] = index['records'][benchmark.PROJECT].copy()
        result = search(index, 'délai', limit=1, compact=True)
        self.assertEqual(result['omitted_matches'], 1)
        self.assertEqual(result['matches'][0]['path'], benchmark.PROJECT)

    def test_linked_evidence_preserves_qualifiers_and_history_anchors(self):
        index = benchmark.synthetic(linked_history=250)
        result = read_record(index, benchmark.PROJECT, include=[benchmark.TERMS]*2)
        text = markdown(result)
        self.assertEqual(len(result['omitted_sections']), 2)
        self.assertEqual(text.count('Inspection approval is required.'), 1)
        self.assertIn('not guaranteed', text)
        self.assertNotIn('Earlier provisional milestone', text)
        with self.assertRaises(ValueError):
            read_record(index, benchmark.PROJECT, include=['unrelated.md'])
        index['records'][benchmark.PROJECT]['text'] += '\n## Conditions\n[Earlier](terms.md#event-log)\n'
        linked = read_record(index, benchmark.PROJECT, include=[benchmark.TERMS])
        self.assertEqual(linked['status'], 'budget_exceeded')
        self.assertFalse(linked['blocks'])
        self.assertNotIn('included in full', markdown(linked))
        linked = read_record(index, benchmark.PROJECT, include=[benchmark.TERMS], max_chars=100000)
        self.assertIn('Earlier provisional milestone', markdown(linked))
        self.assertEqual(len(linked['omitted_sections']), 1)

    def test_selected_reference_definitions_survive_history_omission(self):
        index = benchmark.synthetic()
        record = index['records'][benchmark.PROJECT]
        record['text'] = record['text'].replace('(terms.md#delivery-conditions)', '[delivery]')
        record['text'] += '\n[delivery]: terms.md#delivery-conditions\n'
        text = markdown(read_record(index, benchmark.PROJECT, include=[benchmark.TERMS]))
        self.assertIn('[delivery]: terms.md#delivery-conditions', text)
        self.assertNotIn('Earlier provisional milestone', text)
        self.assertIn('Inspection approval is required.', text)

    def test_full_and_rendered_budgets(self):
        index = benchmark.synthetic()
        result = read_record(index, benchmark.PROJECT, full=True, max_chars=100000)
        self.assertIn('Earlier provisional milestone', markdown(result))
        self.assertEqual(result['omitted_sections'], [])
        for output in (result, search(index, 'delivery', compact=True)):
            output['warnings'] = ['warning' * 1000]
            for as_json in (True, False):
                text, code = render(output, as_json)
                self.assertEqual(code, 0)
                self.assertEqual(render(output, as_json, len(text)), (text, 0))
                for limit in (1, 50, 250, len(text)-1):
                    refusal, code = render(output, as_json, limit)
                    self.assertEqual(code, 2)
                    self.assertLessEqual(len(refusal), limit)
                    self.assertNotIn('2030-06-15', refusal)
                    if refusal:
                        self.assertEqual(json.loads(refusal)['status'], 'budget_exceeded')

    def test_compact_batch_preserves_distinct_sources_and_every_block(self):
        index = benchmark.synthetic(conflict=True)
        other = '2.core/sources/notes/exception.md'
        result = read_record(index, benchmark.PROJECT, also=[other, benchmark.TERMS, other])
        text, code = render(result, compact=True)
        self.assertEqual(code, 0)
        self.assertLess(len(text), len(markdown(result)))
        self.assertEqual(text.count('Source: '), 3)
        self.assertEqual(text.count('suspended'), 1)
        self.assertIn(index['revision'], text)
        self.assertIn('History omitted: #event-log', text)
        for path in (benchmark.PROJECT, other, benchmark.TERMS):
            blocks = [b for b in result['blocks'] if b['path'] == path]
            self.assertIn(''.join(b['text'] for b in blocks), text)
            for block in blocks:
                if block['anchor']:
                    self.assertIn('#' + block['anchor'], text)
        for ref in result['references']:
            self.assertIn(ref['link'], text)
            self.assertIn(ref['status'], text)
        raw, code = render(result, as_json=True, compact=True)
        self.assertEqual(json.loads(raw), result)
        self.assertLess(len(raw), len(render(result, as_json=True)[0]))

    def test_batch_promotes_history_and_never_returns_partial_evidence(self):
        index = benchmark.synthetic(linked_history=250)
        index['records'][benchmark.TERMS]['text'] = (
            '[Earlier](delivery-plan.md#event-log)\n' + index['records'][benchmark.TERMS]['text'])
        index['warnings'] = ['Check source coverage']
        result = read_record(index, benchmark.PROJECT, also=[benchmark.TERMS])
        text, code = render(result, compact=True)
        self.assertEqual(code, 2)
        self.assertIn('Check source coverage', text)
        self.assertIn(str(result['required_chars']), text)
        self.assertNotIn('2030-06-15', text)
        self.assertNotIn('Inspection approval is required.', text)
        result = read_record(index, benchmark.PROJECT, also=[benchmark.TERMS],
                             max_chars=result['required_chars'])
        text, code = render(result, compact=True)
        self.assertEqual(code, 0)
        self.assertIn('Earlier provisional milestone', text)
        self.assertIn('Check source coverage', text)
        for as_json in (False, True):
            refusal, code = render(result, as_json, max_output=250, compact=True)
            self.assertEqual(code, 2)
            self.assertNotIn('2030-06-15', refusal)
            self.assertLessEqual(len(refusal), 250)

    def test_explicit_batch_never_weakens_link_constraints(self):
        index = benchmark.synthetic(broken=True)
        result = read_record(index, benchmark.PROJECT, also=[benchmark.TERMS])
        text, _ = render(result, compact=True)
        self.assertIn('Unresolved anchor', text)
        self.assertIn('terms.md#missing (unresolved anchor)', text)
        for options in (dict(also=['missing.md']), dict(also=[benchmark.TERMS], expand=True),
                        dict(also=[benchmark.TERMS], include=[benchmark.TERMS])):
            with self.assertRaises(ValueError):
                read_record(index, benchmark.PROJECT, **options)
