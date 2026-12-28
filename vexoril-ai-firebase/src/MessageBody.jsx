import { useEffect, useState } from "react";
import { Paperclip, Download } from "lucide-react";
import { supabase } from "./supabase";

const MARK = /\[\[(gambar|file):([^\]]+)\]\]/g;
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s](?:[^*\n]*[^*\s])?\*)/g;
const FENCE = /^\s*```/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*(\d+)[.)]\s+(.*)$/;

// Teks dirender sebagai elemen React (bukan HTML mentah), jadi aman dari XSS.
function inline(text) {
  return text.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith("**")) return <strong key={i}>{inline(part.slice(2, -2))}</strong>;
    if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    return <em key={i}>{part.slice(1, -1)}</em>;
  });
}

function blocks(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let i = 0;
  const special = l => FENCE.test(l) || HEADING.test(l) || BULLET.test(l) || NUMBER.test(l);

  while (i < lines.length) {
    const line = lines[i];
    const key = i;
    if (FENCE.test(line)) {
      const code = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push(<pre key={key}><code>{code.join("\n")}</code></pre>);
    } else if (HEADING.test(line)) {
      out.push(<h3 key={key}>{inline(line.match(HEADING)[1])}</h3>);
      i++;
    } else if (BULLET.test(line)) {
      const items = [];
      while (i < lines.length && BULLET.test(lines[i])) items.push(lines[i++].match(BULLET)[1]);
      out.push(<ul key={key}>{items.map((t, n) => <li key={n}>{inline(t)}</li>)}</ul>);
    } else if (NUMBER.test(line)) {
      const start = Number(line.match(NUMBER)[1]);
      const items = [];
      while (i < lines.length && NUMBER.test(lines[i])) items.push(lines[i++].match(NUMBER)[2]);
      out.push(<ol key={key} start={start}>{items.map((t, n) => <li key={n}>{inline(t)}</li>)}</ol>);
    } else if (!line.trim()) {
      i++;
    } else {
      const para = [];
      while (i < lines.length && lines[i].trim() && !special(lines[i])) para.push(lines[i++]);
      out.push(<p key={key}>{inline(para.join("\n"))}</p>);
    }
  }
  return out;
}

function StoredImage({ path }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    supabase.storage.from("chat-images").createSignedUrl(path, 3600)
      .then(({ data }) => setUrl(data?.signedUrl || ""));
  }, [path]);
  if (!url) return <p className="muted">Memuat gambar...</p>;
  // Parameter "download" membuat Supabase mengirim file sebagai unduhan.
  const downloadUrl = `${url}&download=vexoril-${path.split("/").pop()}`;
  return (
    <div>
      <a href={url} target="_blank" rel="noreferrer"><img className="chat-image" src={url} alt="Gambar di chat" /></a>
      <div><a className="file-chip" href={downloadUrl}><Download size={12} /> Download gambar</a></div>
    </div>
  );
}

export default function MessageBody({ content }) {
  const marks = [...content.matchAll(MARK)];
  return <div className="message-text">
    {blocks(content.replace(MARK, "").trim())}
    {marks.map(([, type, value], i) => type === "gambar"
      ? <StoredImage key={i} path={value} />
      : <div className="file-chip" key={i}><Paperclip size={12} />{value}</div>)}
  </div>;
}
