import { appPath } from "../../offline/paths.mjs";

// Static hosts and cached installations cannot rely on server redirects.
export default function LegacyConnectionPage() {
  const settings = appPath("/settings/");
  return <>
    <meta httpEquiv="refresh" content={`0;url=${settings}`} />
    <a href={settings}>Open Settings</a>
  </>;
}
