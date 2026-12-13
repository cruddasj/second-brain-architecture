// Build only. Never pass the raw remote (which may contain credentials) to the browser.
module.exports = function explorerSource(origin, revision) {
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(origin);
  if (!match || !/^[a-f0-9]{40}$/.test(revision)) return "";
  return `https://github.com/${match[1]}/tree/${revision}/3.add-ons/browser-explorer`;
};
