#!/usr/bin/env python3
"""Synthetic retrieval evaluation. All examples exist only in process memory."""
from __future__ import annotations

import argparse
import json
import sys
from math import ceil
from statistics import median
from time import perf_counter

from retrieve import describe, read_record, render, search

MODES = ('detailed', 'compact', 'batch')
PROJECT = '2.core/knowledge/projects/delivery-plan.md'
TERMS = '2.core/knowledge/projects/terms.md'
EXPECTED = ('2030-06-15', 'only after inspection approval', 'not guaranteed',
            'Inspection approval is required.', 'terms.md#delivery-conditions')


def synthetic(history=250, linked_history=0, distractors=0, conflict=False, broken=False):
    def events(count):
        return ''.join(f'- Historical inspection {n} on 2020-01-01. Earlier provisional milestone.\n'
                       for n in range(count))

    project = ('---\ntitle: Delivery plan\naliases: [dispatch schedule, délai]\n---\n'
               '# Delivery plan\n## Purpose\nDeliver a sample.\n## Current state\n'
               'Delivery on 2030-06-15 only after inspection approval.\n'
               '## Uncertainty\nThe date is not guaranteed.\n'
               '## Related records\n[Terms](terms.md#delivery-conditions)\n'
               '## Event log\n' + events(history))
    terms = ('# Terms\n## Delivery conditions\nInspection approval is required.\n'
             '## Event log\n' + events(linked_history))
    if broken:
        project = project.replace('#delivery-conditions', '#missing')
    records = {PROJECT: project, TERMS: terms}
    if conflict:
        records['2.core/sources/notes/exception.md'] = '# Exception\nDispatch schedule suspended.\n'
    for n in range(distractors):
        records[f'2.core/knowledge/projects/other-{n}.md'] = f'# Other {n}\n## Progress\nSample {n}.\n'
    warnings = []
    return {'revision': 'synthetic-only', 'warnings': warnings, 'records': {
        p: describe(p, text, '', warnings) for p, text in records.items()}}


def measure(index, query, *, compact, batch=False, historical=False, known=None, counter=None):
    """Use only returned candidates to choose reads. Score expectations afterwards."""
    started = perf_counter()
    sizes = []
    bodies, paths, warnings = [], [], []

    def charge(kind, result):
        text, code = render(result, compact=batch)
        size = {'stage': kind, 'characters': len(text), 'bytes': len(text.encode())}
        if 'blocks' in result:
            size['body_chars'] = sum(len(b['text']) for b in result['blocks'])
            size['report_chars'] = len(text) - size['body_chars']
        if counter:
            size['tokens'] = counter(text)
        sizes.append(size)
        return code

    if known:
        candidates = [known]
    else:
        found = search(index, query, compact=compact)
        charge('search', found)
        candidates = list(dict.fromkeys(m['path'] for m in found['matches']))
    for path in candidates:
        if path in paths:
            continue
        also = [p for p in candidates if p != path and p not in paths] if batch else []
        result = read_record(index, path, expand=not compact, full=historical, also=also)
        if charge('read', result):
            result = read_record(index, path, expand=not compact, full=historical, also=also,
                                 max_chars=result['required_chars'])
            charge('retry', result)
        # Follow available direct evidence. Do not use the expected file to route.
        if compact:
            for ref in result['references']:
                if ref['status'] == 'available; not retrieved' and ref['path'] not in candidates:
                    candidates.append(ref['path'])
        warnings.extend(result['warnings'])
        for block in result['blocks']:
            paths.append(block['path'])
            bodies.append(block['text'])
    evidence = ''.join(bodies)
    # Scoring only. A wrong top match cannot pass by looking up the answer key.
    passed = bool(candidates) and candidates[0] == PROJECT and all(v in evidence for v in EXPECTED)
    if historical:
        passed = passed and 'Earlier provisional milestone' in evidence
    if query == 'absentword':
        passed = not candidates and not bodies
    if 'terms.md#missing' in index['records'][PROJECT]['text']:
        passed = any('Unresolved anchor' in w for w in warnings) and TERMS not in paths
    if '2.core/sources/notes/exception.md' in index['records']:
        passed = passed and 'Dispatch schedule suspended' in evidence
    return {'passed': passed, 'calls': len(sizes), 'stages': sizes,
            'records_read': len(set(paths)), 'warnings': len(warnings),
            'characters': sum(s['characters'] for s in sizes),
            'bytes': sum(s['bytes'] for s in sizes),
            'elapsed_ms': round((perf_counter() - started) * 1000, 2)}


def instruction_counts(data):
    # Accept exactly four numbers. No paths, record content or token samples.
    if (not isinstance(data, dict) or set(data) != {'first', 'repeat'}
            or any(not isinstance(row, dict) or set(row) != {'characters', 'bytes'}
                   or any(type(n) is not int or n < 0 for n in row.values())
                   for row in data.values())):
        raise ValueError('Expected first and repeat byte and character counts')
    return data


def benchmark(counter=None, instructions=None):
    if instructions is not None:
        instruction_counts(instructions)
    cases = []
    for name, query, options, task in [
        ('milestone', 'delivery next milestone', {}, {}),
        ('alias', 'dispatch schedule', {}, {}),
        ('condition', 'inspection approval', {}, {}),
        ('known', '', {}, {'known': PROJECT}),
        ('short', 'dispatch schedule', {'history': 0}, {}),
        ('large', 'délai', {'distractors': 200}, {}),
        ('competing evidence', 'dispatch schedule', {'conflict': True}, {}),
        ('linked history', 'dispatch schedule', {'linked_history': 250}, {}),
        ('historical', 'dispatch schedule', {}, {'historical': True}),
        ('missing anchor', 'dispatch schedule', {'broken': True}, {}),
        ('no match', 'absentword', {}, {}),
    ]:
        index = synthetic(**options)
        case = {'case': name}
        for mode in MODES:
            metrics = measure(index, query, compact=mode != 'detailed', batch=mode == 'batch',
                              counter=counter, **task)
            if instructions:
                metrics['with_instructions'] = {
                    turn: {**{unit: count + metrics[unit] for unit, count in row.items()},
                           'calls': metrics['calls'] + 1}
                    for turn, row in instructions.items()}
            case[mode] = metrics
        cases.append(case)
    totals = {}
    for mode in MODES:
        values = sorted(c[mode]['characters'] for c in cases)
        totals[mode] = {'median_chars': median(values), 'p95_chars': values[ceil(.95 * len(values))-1],
                        'failures': sum(not c[mode]['passed'] for c in cases)}
    return {'synthetic_only': True, 'cases': cases, 'summary': totals, 'instruction_counts': instructions,
            'scope': 'Synthetic retrieval, retries and optional instruction sizes. No model or billing estimates.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--instruction-sizes', action='store_true', help='Read only aggregate counts from stdin')
    args = parser.parse_args()
    try:
        report = benchmark(instructions=json.load(sys.stdin) if args.instruction_sizes else None)
    except ValueError:
        parser.error('Expected only aggregate instruction sizes')
    print(json.dumps(report, separators=(",", ":")))
    # Only the deliberately crowded legacy ranking is an expected baseline miss.
    failed = any(not c['batch']['passed'] or not c['compact']['passed'] or
                 (c['case'] != 'competing evidence' and not c['detailed']['passed'])
                 for c in report['cases'])
    raise SystemExit(int(failed))
