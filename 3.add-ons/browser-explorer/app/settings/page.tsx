"use client";
import { type FormEvent, useEffect, useState } from "react";
import { setup, tokenSetupURL } from "repository-adapter";
import ApplicationShell from "../application-shell";
import { localMode, useBrain } from "../brain-provider";
import { chooseAppearance, fonts, palettes, savedAppearance } from "../palette";
import InstallApp from "../install-app";

export default function SettingsPage() {
  const { connection, snapshot, loading, busy, message, sync, manageToken, disconnect } = useBrain();
  const [updatingApp, setUpdatingApp] = useState(false);
  const controlsBusy = busy || updatingApp;
  const [editing, setEditing] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 30000);
    return () => window.clearInterval(timer);
  }, []);
  const expiry = connection?.expiresAt ? Date.parse(connection.expiresAt) : 0;
  const expired = expiry > 0 && expiry <= now;
  const due = connection?.reminder && Date.parse(connection.reminder + "T00:00:00") <= now;
  const [previousConnection, setPreviousConnection] = useState(connection);
  const [repository, setRepository] = useState(connection?.repository || "");
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [remember, setRemember] = useState(Boolean(connection?.token));
  // Reset the editable fields only when the saved connection changes.
  if (connection !== previousConnection) {
    setPreviousConnection(connection);
    setRepository(connection?.repository || "");
    setToken("");
    setEditing(false);
    setRemember(Boolean(connection?.token));
    setShowToken(false);
  }
  function toggleEditor(open: boolean) {
    setToken("");
    setShowToken(false);
    setRemember(Boolean(connection?.token));
    setEditing(open);
  }
  async function submit(event: FormEvent) { event.preventDefault(); await sync(repository, token, remember); }
  return <ApplicationShell><section className="reader-workspace connection-page" aria-labelledby="connection-title">
    <header className="reader-header">
      <h2 id="connection-title">Settings</h2>
      <div className="palette-setting">
        <fieldset>
          <legend>Background</legend>
          <div className="background-options">
            {["Light", "Dark"].map(mode => <label key={mode}>
              <input type="radio" name="background" value={mode}
                ref={input => { if (input) input.checked = savedAppearance("background") === mode; }}
                onChange={() => chooseAppearance("background", mode)} />
              <span><i aria-hidden="true" className={mode === "Light" ? "fa-solid fa-sun" : "fa-solid fa-moon"} />{mode}</span>
            </label>)}
          </div>
        </fieldset>
        <label className="palette-picker">
          Colour palette
          <select ref={select => { if (select) select.value = savedAppearance("palette"); }}
            onChange={event => chooseAppearance("palette", event.target.value)}>
            {palettes.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="font-picker">
          Font
          <span aria-hidden="true">Aa</span>
          <select aria-label="Font" ref={select => { if (select) select.value = savedAppearance("font"); }}
            onChange={event => chooseAppearance("font", event.target.value)}>
            {fonts.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
    </header>
    <div className="connection-content">
      <h3 className="eyebrow">Repository connection</h3>
      {localMode ? <section className="connection-notice" role="status"><h3>Development mode - using your local content</h3><p>You started this app with <code>npm run dev</code>. The graph and reader use this checkout, including local edits, from when the development server started. No token is needed and repository sync is disabled.</p><p>Restart the development server to rebuild local content. To test token setup and installation, run <code>npm run build</code>, then <code>npm run preview</code> and open the address it prints.</p></section> : <>
        {snapshot && <section className="connection-notice"><h3 className="connected-repository">Connected to {snapshot.repository}</h3><p>{snapshot.files.length} files · {snapshot.branch} · revision {snapshot.commit.slice(0, 7)}</p><p>Last checked: {new Date(snapshot.checkedAt).toLocaleString()}</p><p>Your saved content remains available if a refresh fails.</p>
          {connection?.token && !expired && !editing && <div className="connection-actions">
            <button type="button" disabled={controlsBusy} onClick={() => {
              if (expiry && expiry <= Date.now()) setNow(Date.now());
              else void sync(snapshot.repository, connection.token!, true);
            }}>{busy ? "Syncing…" : "Refresh content"}</button>
          </div>}
        </section>}
        {snapshot && !editing && <section className="connection-notice" aria-labelledby="token-status">
          <h3 id="token-status">Access token</h3>
          {connection?.token ? <>
            {expiry ? <p>{expired ? "Expired" : "Expires"} <time dateTime={connection.expiresAt}>{new Date(expiry).toLocaleString()}</time></p> : <>
              <p>Expiry unavailable. Check the date with your repository service.</p>
              <label className="token-reminder">Expiry reminder (optional)
                <input type="date" value={connection.reminder || ""} disabled={controlsBusy}
                  onChange={event => void manageToken("remind", event.target.value)} />
              </label>
              {due && <p>Reminder due. Check whether you need a new token.</p>}
            </>}
            {expired && <p>Replace your expired token to refresh. You can still read downloaded notes.</p>}
          </> : <p>{connection?.rejected ? "The saved token was rejected and removed. Replace it to refresh." : "No token saved on this device. Enter one when you want to refresh."}</p>}
          <div className="connection-actions">
            <button type="button" disabled={controlsBusy} onClick={() => toggleEditor(true)}>
              {expired || connection?.rejected ? "Replace token" : connection?.token ? "Change token" : "Enter token"}
            </button>
            {connection?.token && <button type="button" className="secondary-action" disabled={controlsBusy} onClick={() => {
              if (window.confirm("Clear the token from this browser? Your downloaded notes will stay. This does not revoke the token at the repository service.")) void manageToken("clear");
            }}>Clear token</button>}
          </div>
        </section>}
        {(!snapshot || editing) && <form id="connection-form" className="connection-form" onSubmit={submit} aria-busy={busy}>
          {!snapshot && <section className="setup-step" aria-labelledby="repository-step"><div className="setup-step-heading"><span aria-hidden="true">1</span><div><p>First</p><h3 id="repository-step">Choose your repository</h3></div></div><p>Enter the name of your repository, or paste its web address.</p>
          <label>{setup.label}<input value={repository} onChange={event => setRepository(event.target.value)} placeholder="owner/repository" required disabled={loading || controlsBusy || Boolean(snapshot)} autoCapitalize="none" autoCorrect="off" spellCheck={false} /></label>
          </section>}
          <section className="setup-step" aria-labelledby="token-step"><div className="setup-step-heading">{!snapshot && <span aria-hidden="true">2</span>}<div>{!snapshot && <p>Next</p>}<h3 id="token-step">Add a read-only token</h3></div></div><p>Your repository service uses a special key, called a personal access token, to let the explorer download your notes. Read-only access means the explorer cannot change them.</p>
          <div className="connection-token-help"><a href={tokenSetupURL(repository)} target="_blank" rel="noreferrer"><span>Create a read-only access token</span><i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a><p>{setup.instructions}</p></div>
          <label htmlFor="connection-token">{setup.tokenLabel}</label><div className="connection-token-input"><input id="connection-token" type={showToken ? "text" : "password"} value={token} onChange={event => setToken(event.target.value)} required disabled={loading || controlsBusy} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} /><button type="button" className="token-visibility" onClick={() => setShowToken(value => !value)} aria-controls="connection-token" aria-label={showToken ? "Hide access token" : "Show access token"} aria-pressed={showToken}>{showToken ? "Hide" : "Show"}</button></div>
          </section>
          <section className="setup-step" aria-labelledby="remember-step"><div className="setup-step-heading">{!snapshot && <span aria-hidden="true">3</span>}<div>{!snapshot && <p>Finally</p>}<h3 id="remember-step">Remember on this device?</h3></div></div><p>Save the token on this device if you want quicker updates later. Leave this off on a shared or public device.</p>
          <div><button className="connection-token-toggle" type="button" aria-pressed={remember} aria-describedby="token-device-guidance" onClick={() => setRemember(value => !value)} disabled={controlsBusy}>Remember token on this device</button><p id="token-device-guidance" className="connection-token-guidance">Only on a trusted, private device.</p></div>
          <p>You won&apos;t need the token just to read notes you&apos;ve already downloaded.</p></section>
          <div className="connection-actions">
            <button type="submit" disabled={loading || controlsBusy}>{busy ? "Syncing…" : snapshot ? "Verify and refresh" : "Connect and sync"}</button>
            {snapshot && <button type="button" className="secondary-action" disabled={controlsBusy} onClick={() => toggleEditor(false)}>Cancel</button>}
          </div>
        </form>}
        {message && <p className="connection-feedback" role="status" aria-live="polite">{message}</p>}
        {snapshot && !editing && <button type="button" className="disconnect-action" disabled={controlsBusy} onClick={() => {
          if (window.confirm("Remove the saved connection, token and downloaded Markdown from this browser?")) void disconnect();
        }}>Disconnect and clear device copy</button>}
        <details className="setup-privacy"><summary>How your information is used</summary><p>{setup.privacy}</p></details>
      </>}
      {localMode && message && <p role="status" aria-live="polite">{message}</p>}
      <InstallApp disabled={loading || busy} onUpdatingChange={setUpdatingApp} />
    </div>
  </section></ApplicationShell>;
}
