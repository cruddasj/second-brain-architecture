import { useState } from "react";
import { decodeHTMLStrict } from "entities";
import type { Token, Tokens } from "marked";

function plainText(tokens: Token[]): string {
  return tokens.map(token => {
    if ("tokens" in token && token.tokens) return plainText(token.tokens);
    if (token.type === "text") return decodeHTMLStrict(token.text);
    return "text" in token ? token.text : " ";
  }).join("");
}

export default function ReaderImage({ image, source }: { image: Tokens.Image; source?: string }) {
  const [allowed, setAllowed] = useState(false);
  const [failed, setFailed] = useState(false);
  const alt = plainText(image.tokens);
  const title = image.title ? decodeHTMLStrict(image.title) : undefined;
  const href = decodeHTMLStrict(image.href);
  const url = /^https?:\/\//i.test(href) ? URL.parse(href) : null;
  const remote = url && !url.username && !url.password ? url : null;
  const src = remote?.href ?? source;
  if (!src || failed) return <span>{alt || "Image unavailable"}</span>;
  if (remote && !allowed) {
    return <button type="button" className="load-image" onClick={event => {
      event.preventDefault();
      setAllowed(true);
    }}>{alt ? alt + " · " : ""}Load image from {remote.host}</button>;
  }
  // The static reader has no image optimisation server.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} title={title} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
