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

  function submitParsed(parsed: unknown) {
    setError(null);
    setSubmitting(true);
    post(MessageType.PlanRequest, { bundle: parsed });
  }

  function submit(raw: string) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setError("That is not valid JSON. Paste or upload the bundle from the color studio.");
      return;
    }
    submitParsed(parsed);
  }

  // A single file flows through the textarea (shown for transparency). Multiple
  // files are assembled into the { filename: content } map the parser accepts —
  // e.g. the repo's manifest.json + *.tokens.json selected together.
  async function onFiles(fileList: FileList | null) {
    if (submitting || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    if (fileRef.current) fileRef.current.value = "";

    if (files.length === 1) {
      const content = await files[0].text();
      setText(content);
      submit(content);
      return;
    }

    const map: Record<string, unknown> = {};
    let current = "";
    try {
      for (const f of files) {
        current = f.name;
        map[f.name] = JSON.parse(await f.text());
      }
    } catch {
      setError(`"${current}" is not valid JSON. Select the token files, including manifest.json.`);
      return;
    }
    setText("");
    submitParsed(map);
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
      <div className="header">
        <div className="title">Token Importer</div>
        <div className="subtitle">Bring updated colors from the theme pipeline back into Figma.</div>
      </div>

      {phase === "input" && (
        <>
          <div
            className={`dropzone${dragover ? " dragover" : ""}${submitting ? " disabled" : ""}`}
            onClick={() => { if (!submitting) fileRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); if (!submitting) setDragover(true); }}
            onDragLeave={() => setDragover(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragover(false);
              if (submitting) return;
              onFiles(e.dataTransfer.files);
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v10m0 0 4-4m-4 4-4-4" />
              <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
            </svg>
            <span className="dropzone-primary">Drop your token files here</span>
            <span>a bundle .json, or manifest.json + *.tokens.json</span>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            multiple
            style={{ display: "none" }}
            onChange={(e) => onFiles(e.target.files)}
          />
          <div className="or">or paste studio output</div>
          <textarea
            className="textarea"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='{ "manifest": …, "files": … }'
          />
          <button className="btn btn-primary btn-full" disabled={!text.trim() || submitting} onClick={() => submit(text)}>
            {submitting ? "Parsing…" : "Parse & preview"}
          </button>
          {error && <div className="error">{error}</div>}
        </>
      )}

      {phase === "preview" && summary && (
        <>
          <div className="card">
            <div className="card-head">
              <span className="card-count">{summary.update + summary.create}</span>
              <span className="card-sub">
                variable{summary.update + summary.create === 1 ? "" : "s"} will be written
                {" · "}{summary.collections} collection{summary.collections === 1 ? "" : "s"}
              </span>
            </div>
            <div className="stats">
              <div className="stat updated">
                <span className="stat-num">{summary.update}</span>
                <span className="stat-label">Updated</span>
              </div>
              <div className="stat created">
                <span className="stat-num">{summary.create}</span>
                <span className="stat-label">Created</span>
              </div>
              <div className="stat skipped">
                <span className="stat-num">{summary.skip}</span>
                <span className="stat-label">Skipped</span>
              </div>
            </div>
          </div>
          {warnings.length > 0 && (
            <div className="notice warn">
              <div className="notice-head">{warnings.length} warning{warnings.length === 1 ? "" : "s"}</div>
              <ul>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
          <div className="btn-row">
            <button className="btn btn-secondary" onClick={reset}>Cancel</button>
            <button className="btn btn-primary" onClick={() => { setPhase("applying"); post(MessageType.ApplyRequest); }}>
              Apply to Figma
            </button>
          </div>
        </>
      )}

      {phase === "applying" && (
        <div className="applying">
          <div className="spinner" />
          <span>Applying to Figma…</span>
        </div>
      )}

      {phase === "done" && report && (
        <>
          <div className="card">
            <div className="card-title">
              <svg className="done-check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              Import complete
            </div>
            <div className="stats">
              <div className="stat updated">
                <span className="stat-num">{report.updated}</span>
                <span className="stat-label">Updated</span>
              </div>
              <div className="stat created">
                <span className="stat-num">{report.created}</span>
                <span className="stat-label">Created</span>
              </div>
              <div className="stat skipped">
                <span className="stat-num">{report.skipped}</span>
                <span className="stat-label">Skipped</span>
              </div>
            </div>
            {report.failed.length > 0 && (
              <div className="notice danger">
                <div className="notice-head">{report.failed.length} failed</div>
                <ul>{report.failed.map((f, i) => <li key={i}>{f.tokenName} ({f.mode}): {f.message}</li>)}</ul>
              </div>
            )}
          </div>
          <button className="btn btn-primary btn-full" onClick={reset}>Import another</button>
        </>
      )}
    </div>
  );
}

const container = document.getElementById("pluginUI");
if (container) createRoot(container).render(<App />);
