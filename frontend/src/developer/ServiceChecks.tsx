import { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BrainCircuit,
  CheckCircle2,
  CloudDownload,
  FileDown,
  History,
  Play,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { api, stamp } from "../api";
import { saveFile } from "../workbench/shared";
import {
  Facts,
  Suggestion,
  pretty,
  type Proposal,
  type Source,
  type Locator,
} from "./SourceFacts";
import type { Preview } from "./CheckHistory";
import "./sources.css";

export type Service = "shopify" | "huggingface";
type Open = (next?: Service) => void;
const services = {
  shopify: {
    name: "Shopify",
    icon: ShoppingBag,
    detail: "Price, currency & availability",
  },
  huggingface: {
    name: "Hugging Face",
    icon: BrainCircuit,
    detail: "Task, access & model claims",
  },
};
const url = "developer/sources";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "The request failed. Please retry.";

export function SourceChoices({ open }: { open: Open }) {
  return (
    <div className="src-choices">
      <small>Check a public source</small>
      {(["shopify", "huggingface"] as const).map((id) => {
        const { name, icon: Icon, detail } = services[id];
        return (
          <button
            key={id}
            onClick={() => open(id)}
            aria-label={"Check " + name}
          >
            <Icon />
            <b>{name}</b>
            <small>{detail}</small>
            <ArrowUpRight />
          </button>
        );
      })}
    </div>
  );
}

export default function ServiceChecks({
  service,
  practice,
  open,
}: {
  service: Service;
  practice: boolean;
  open: Open;
}) {
  const shop = service === "shopify";
  const { name, icon: Icon } = services[service];
  const other = shop ? "huggingface" : "shopify";
  const [store, setStore] = useState("mock.shop");
  const [product, setProduct] = useState("sweatpants");
  const [variant, setVariant] = useState("1");
  const [repo, setRepo] = useState("google-bert/bert-base-uncased");
  const [source, show] = useState<Source>();
  const verdictPanel = useRef<HTMLElement>(null);
  const [draft, write] = useState("");
  const [result, judge] = useState<Preview>();
  const [suggestion, offer] = useState<Proposal>();
  const [readingProposal, inspect] = useState(false);
  const [confirm, review] = useState(false);
  const [busy, wait] = useState("sample");
  const [error, warn] = useState("");
  const [before, prior] = useState<{
    original: Preview;
    correction: "reference" | "gemini";
    suggestion?: Proposal;
  }>();
  const locator: Locator = shop
    ? { store, product, variant: Number(variant) }
    : { repo };
  const dirty =
    source &&
    Object.entries(locator).some(
      ([key, value]) => source.locator[key as keyof Locator] !== value,
    );
  function edit(value: string) {
    write(value);
    judge(undefined);
    review(false);
    offer(undefined);
    prior(undefined);
    warn("");
  }
  async function read(op: "sample" | "read", signal?: AbortSignal) {
    wait(op);
    warn("");
    review(false);
    try {
      const item = await api<Source>(
        url,
        { service, op, ...(op === "read" ? locator : {}) },
        signal,
      );
      if (signal?.aborted) return;
      const retain =
        op === "read" && source && !dirty && draft !== pretty(source.draft);
      show(item);
      edit(retain ? draft : pretty(item.draft));
      if (shop) {
        setStore(item.locator.store!);
        setProduct(item.locator.product!);
        setVariant(String(item.locator.variant));
      } else setRepo(item.locator.repo!);
    } catch (e) {
      if (signal?.aborted) return;
      warn(message(e));
      show(undefined);
      judge(undefined);
      offer(undefined);
    } finally {
      if (!signal?.aborted) wait("");
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void read("sample", controller.signal);
    return () => controller.abort();
  }, []);
  async function compare(correction?: "reference" | "gemini") {
    if (!source || dirty || busy) return;
    const text = correction
      ? pretty(
          correction === "gemini" ? suggestion!.proposal : source.reference,
        )
      : draft;
    wait("compare");
    review(false);
    warn("");
    try {
      const row = await api<Preview>(url, {
        service,
        op: "compare",
        snapshot: source.snapshot,
        text,
      });
      if (correction && result) {
        prior({ original: result, correction, suggestion });
        write(text);
      }
      judge(row);
      requestAnimationFrame(() => {
        const panel = verdictPanel.current;
        if (panel && panel.getBoundingClientRect().top < 0)
          panel.scrollIntoView({ block: "start" });
      });
      offer(undefined);
    } catch (e) {
      warn(message(e));
    } finally {
      wait("");
    }
  }
  async function suggest(replay = false) {
    if (!source || dirty || busy || (!replay && (practice || !confirm))) return;
    wait(replay ? "replay" : "suggest");
    review(false);
    warn("");
    try {
      offer(
        await api<Proposal>(url, {
          service,
          op: replay ? "replay" : "suggest",
          snapshot: source.snapshot,
          text: draft,
        }),
      );
      inspect(true);
    } catch (e) {
      warn(message(e));
    } finally {
      wait("");
    }
  }
  function download() {
    if (!result || !source) return;
    const advice = suggestion ?? before?.suggestion;
    saveFile("relay-" + service + "-check", {
      service,
      mode: source.mode,
      read_at: source.read_at,
      revision: source.revision,
      original: before?.original,
      correction: before?.correction,
      result,
      advice: advice && {
        model: advice.model,
        recorded: !!advice.recorded,
        usage: advice.usage,
        ms: advice.ms,
        state: advice.state,
        fields: advice.fields,
      },
      scope:
        "Compared against one source snapshot. Field names and outcomes only. No write was attempted.",
    });
  }
  const issues = Object.values(result?.fields ?? {}).filter(
    (v) => v !== "match",
  ).length;
  const held = result?.state === "hold";
  const live = source?.mode === "live";
  const locked = !!busy;
  return (
    <section
      className="wb-stack dc-connect src-check"
      aria-label={name + " source check"}
    >
      <div className="wb-row src-switch">
        <button disabled={locked} onClick={() => open()}>
          <ArrowLeft /> All connections
        </button>
        <button disabled={locked} onClick={() => open(other)}>
          Check {services[other].name} <ArrowUpRight />
        </button>
      </div>
      <div className="src-layout">
        <section ref={verdictPanel} className="wb-card wb-stack">
          <div className="wb-row">
            <h3>
              <Icon /> {name}
            </h3>
            {source && (
              <small className={live ? "pj-ok" : "src-recorded"}>
                {live
                  ? source.locator.store === "mock.shop"
                    ? "Live demo store"
                    : "Live public read"
                  : "Recorded source"}
                {" · "}
                {stamp(source.read_at)}
                {live && " · " + Math.round(source.ms!) + " ms"}
              </small>
            )}
          </div>
          {!practice ? (
            <form
              className={"src-request" + (shop ? " store" : "")}
              onSubmit={(e) => {
                e.preventDefault();
                void read("read");
              }}
            >
              {shop ? (
                <>
                  <label>
                    Shop name
                    <input
                      required
                      value={store}
                      maxLength={62}
                      disabled={locked}
                      onChange={(e) => setStore(e.target.value)}
                    />
                  </label>
                  <label>
                    Product handle
                    <input
                      required
                      value={product}
                      maxLength={140}
                      disabled={locked}
                      onChange={(e) => setProduct(e.target.value)}
                    />
                  </label>
                  <label>
                    Variant
                    <input
                      required
                      type="number"
                      min="1"
                      max="20"
                      value={variant}
                      disabled={locked}
                      onChange={(e) => setVariant(e.target.value)}
                    />
                  </label>
                </>
              ) : (
                <label>
                  Public model ID
                  <input
                    required
                    value={repo}
                    maxLength={193}
                    disabled={locked}
                    onChange={(e) => setRepo(e.target.value)}
                  />
                </label>
              )}
              <button className="primary" disabled={locked}>
                <CloudDownload />
                {busy === "read" ? "Reading…" : "Read live"}
              </button>
            </form>
          ) : (
            <p>
              Practice uses the saved{" "}
              {shop ? "mock.shop product" : "Hub record"}. Live reads and Gemini
              are available in the private workspace.
            </p>
          )}
          {dirty ? (
            <p role="status">
              Read the new selection before comparing a draft.
            </p>
          ) : (
            source && (
              <>
                <Facts source={source} result={result} draft={draft} />
                {result && (
                  <div className="wb-row src-result" role="status">
                    <b className={held ? "pj-hold" : "pj-ok"}>
                      {held ? <TriangleAlert /> : <CheckCircle2 />}
                      {held
                        ? "Hold · " +
                          issues +
                          (issues === 1 ? " difference" : " differences")
                        : "Source matches"}
                    </b>
                    <button onClick={download} disabled={locked}>
                      <FileDown /> Save report
                    </button>
                  </div>
                )}
              </>
            )
          )}
          <div className="wb-row">
            <small>
              {shop
                ? "Public storefront · Read only"
                : (source?.revision && !dirty
                    ? "Revision " + source.revision.slice(0, 9) + " · "
                    : "") + "Metadata only · No weights"}
            </small>
            {(!practice || !source) && (
              <button disabled={locked} onClick={() => read("sample")}>
                <History /> Recorded example
              </button>
            )}
          </div>
          {source && !dirty && !practice && (
            <a
              className="src-open"
              href={
                shop
                  ? source.locator.store === "mock.shop"
                    ? "https://mock.shop/"
                    : "https://" +
                      source.locator.store +
                      ".myshopify.com/products/" +
                      source.locator.product
                  : "https://huggingface.co/" +
                    source.locator.repo +
                    "/tree/" +
                    source.revision
              }
              target="_blank"
              rel="noreferrer"
            >
              {shop
                ? source.locator.store === "mock.shop"
                  ? "About the demo store"
                  : "View product"
                : "View Hub revision"}{" "}
              <ArrowUpRight />
            </a>
          )}
          {source && result && !dirty && (
            <small>
              Checked against this snapshot only. The report includes field
              names and verdicts. No destination was updated.
            </small>
          )}
        </section>
        <section className="wb-card wb-stack">
          <div className="wb-row">
            <h3>{shop ? "Product listing" : "Model listing"}</h3>
            {source && suggestion ? (
              <button
                disabled={locked || dirty}
                onClick={() => inspect(!readingProposal)}
              >
                {readingProposal ? "Back to draft" : "Review proposal"}
              </button>
            ) : (
              source && (
                <button
                  disabled={locked || dirty}
                  onClick={() => edit(pretty(source.draft))}
                >
                  <RotateCcw /> Reset draft
                </button>
              )
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          {source && !dirty ? (
            <>
              {suggestion && readingProposal ? (
                <Suggestion
                  row={suggestion}
                  adopt={() => {
                    if (!locked) void compare("gemini");
                  }}
                />
              ) : (
                <>
                  <p>
                    {before
                      ? "Rechecked against the same source after using " +
                        (before.correction === "gemini"
                          ? before.suggestion?.recorded
                            ? "the recorded Gemini proposal."
                            : "the Gemini proposal."
                          : "the reference.")
                      : draft === pretty(source.draft)
                        ? "Example draft with deliberate errors. Edit it or paste your own JSON."
                        : "Your draft · Use public, non-sensitive data only."}
                  </p>
                  <textarea
                    aria-label="Listing draft"
                    disabled={locked}
                    value={draft}
                    spellCheck={false}
                    rows={8}
                    maxLength={64000}
                    onChange={(e) => edit(e.target.value)}
                  />
                </>
              )}
              <div className="wb-row">
                {!(readingProposal && suggestion) && (
                  <button
                    className="primary"
                    disabled={locked || !draft.trim()}
                    onClick={() => compare()}
                  >
                    <Play /> Compare fields
                  </button>
                )}
                {held &&
                  !(
                    suggestion &&
                    readingProposal &&
                    suggestion.state === "match"
                  ) && (
                    <button
                      disabled={locked}
                      onClick={() => compare("reference")}
                    >
                      <CheckCircle2 /> Use source & recheck
                    </button>
                  )}
              </div>
              {held &&
                !live &&
                !suggestion &&
                draft === pretty(source.draft) && (
                  <div className="src-assist wb-stack">
                    <button disabled={locked} onClick={() => suggest(true)}>
                      <History />
                      Replay Gemini proposal
                    </button>
                    <small>
                      Original hosted reply · Rechecked locally · No new usage
                    </small>
                  </div>
                )}
              {held && !practice && !suggestion && (
                <div className="src-assist wb-stack">
                  {confirm ? (
                    <>
                      <p>
                        Send the displayed source fields and draft to hosted
                        Gemini for one suggestion? This uses one call from your
                        daily allowance.
                      </p>
                      <div className="wb-row">
                        <button disabled={locked} onClick={() => review(false)}>
                          Cancel
                        </button>
                        <button disabled={locked} onClick={() => suggest()}>
                          <Sparkles /> Send to Gemini
                        </button>
                      </div>
                    </>
                  ) : (
                    <button disabled={locked} onClick={() => review(true)}>
                      <Sparkles />
                      {busy === "suggest"
                        ? "Checking proposal…"
                        : "Suggest with Gemini"}
                    </button>
                  )}
                </div>
              )}
              <small>
                {held
                  ? "Unexpected fields have no support in the selected record."
                  : "Local field comparison · No saved history or automatic model calls."}
              </small>
            </>
          ) : (
            <p>
              {busy
                ? "Loading the source…"
                : "Choose a valid source or load the recorded example."}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
