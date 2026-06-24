import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import {
  MessageType,
  PlanReadyPayload,
  ApplyDonePayload,
  ErrorPayload,
} from "@typings/messageType";
import "./css/ui.css";

type Phase = "input" | "preview" | "applying" | "done";

function post(type: MessageType, payload?: unknown) {
  parent.postMessage({ pluginMessage: { type, payload } }, "*");
}

function App() {
  const [phase, setPhase] = useState<Phase>("input");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<PlanReadyPayload["summary"] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [report, setReport] = useState<ApplyDonePayload | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragover, setDragover] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    window.onmessage = (event) => {
      const msg = event.data?.pluginMessage;
      if (!msg) return;
      if (msg.type === MessageType.PlanReady) {
        const p = msg.payload as PlanReadyPayload;
        setSummary(p.summary);
        setWarnings(p.warnings);
        setPhase("preview");
        setError(null);
        setSubmitting(false);
      } else if (msg.type === MessageType.ApplyDone) {
        setReport(msg.payload as ApplyDonePayload);
        setPhase("done");
        setSubmitting(false);
      } else if (msg.type === MessageType.Error) {
        setError((msg.payload as ErrorPayload).message);
        setPhase("input");
        setSubmitting(false);
      }
    };
  }, []);

  function submit(raw: string) {
    setError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setError("That is not valid JSON. Paste or upload the bundle from the color studio.");
      return;
    }
    setSubmitting(true);
    post(MessageType.PlanRequest, { bundle: parsed });
  }

  function onFile(file: File) {
    if (submitting) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      if (fileRef.current) fileRef.current.value = "";
      setText(content);
      submit(content);
    };
    reader.readAsText(file);
  }

  function reset() {
    setPhase("input");
    setText("");
    setSummary(null);
    setWarnings([]);
    setReport(null);
    setError(null);
    setSubmitting(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <div className="wrap">
      <div>
        <b>Framna Token Importer</b>
        <div className="muted">Bring updated colors from the theme pipeline back into Figma.</div>
      </div>

      {phase === "input" && (
        <>
          <div
            className={`dropzone${dragover ? " dragover" : ""}`}
            onClick={() => { if (!submitting) fileRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); if (!submitting) setDragover(true); }}
            onDragLeave={() => setDragover(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragover(false);
              if (submitting) return;
              const f = e.dataTransfer.files?.[0];
              if (f) onFile(f);
            }}
          >
            Drop a bundle .json here, or click to choose a file
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }}
          />
          <div className="muted">…or paste the studio's "Copy tokens for Figma" output:</div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder='{ "manifest": ..., "files": ... }' />
          <button className="primary" disabled={!text.trim() || submitting} onClick={() => submit(text)}>{submitting ? "Parsing…" : "Parse & preview"}</button>
          {error && <div className="error">{error}</div>}
        </>
      )}

      {phase === "preview" && summary && (
        <>
          <div className="summary">
            <b>{summary.update + summary.create} variables will be written</b>
            <div>{summary.collections} collection(s)</div>
            <div>{summary.update} updated · {summary.create} created · {summary.skip} skipped</div>
          </div>
          {warnings.length > 0 && (
            <div className="warnings">
              {warnings.length} warning(s):
              <ul>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
          <div className="row">
            <button className="secondary" onClick={reset}>Cancel</button>
            <button className="primary" onClick={() => { setPhase("applying"); post(MessageType.ApplyRequest); }}>
              Apply to Figma
            </button>
          </div>
        </>
      )}

      {phase === "applying" && <div>Applying…</div>}

      {phase === "done" && report && (
        <>
          <div className="summary">
            <b>Done</b>
            <div>{report.updated} updated · {report.created} created · {report.skipped} skipped</div>
            {report.failed.length > 0 && (
              <div className="warnings">
                {report.failed.length} failed:
                <ul>{report.failed.map((f, i) => <li key={i}>{f.tokenName} ({f.mode}): {f.message}</li>)}</ul>
              </div>
            )}
          </div>
          <button className="primary" onClick={reset}>Import another</button>
        </>
      )}
    </div>
  );
}

const container = document.getElementById("pluginUI");
if (container) createRoot(container).render(<App />);
