import { Guide } from "./Guide";
import { ArrowUpRight, FlaskConical, RefreshCw } from "lucide-react";
import { apps, appUrl, kinds, relay, type Kind } from "../examples/contract";
import { useData, type PageProps } from "../operations/shared";
import "./examples.css";

export function Practice() {
  return (
    <div className="practice-bar">
      <span>
        <FlaskConical />{" "}
        <b>{location.port === "11655" ? "Practice · Rehearsal" : "Practice"}</b>{" "}
        · Scripted replies · Recorded runs labeled
      </span>
      <Guide />
      <a href={relay(1654, "home")}>
        Private workspace <ArrowUpRight />
      </a>
    </div>
  );
}

export default function Examples({ desk }: PageProps) {
  const { data, error } = useData<{ ready: boolean; apps: Kind[] }>(
    "examples",
    desk,
  );
  const here = desk.box?.examples;
  return (
    <section className="aw-examples" aria-label="Connected app examples">
      <div>
        <h3>
          <FlaskConical />
          {here ? "Open a connected app" : "Try a complete example"}
        </h3>
        {data?.ready ? (
          <p>
            {here
              ? "Pick a case, review it in Relay, then collect the approved draft in the app."
              : "Separate practice data and scripted replies. Try a handoff without using your Gemini key."}
          </p>
        ) : (
          <p>
            {error ||
              (!data ? (
                "Checking the local apps…"
              ) : (
                <>
                  Launch <b>Relay Examples.command</b> to use the three client
                  apps with scripted responses.
                </>
              ))}
          </p>
        )}
      </div>
      <div>
        {data?.ready && !here && (
          <a
            className="practice-link"
            href={relay(1655, "home")}
            target="_blank"
            rel="noreferrer"
          >
            Practice workspace
            <ArrowUpRight />
          </a>
        )}
        {here && (
          <button
            onClick={() => desk.jump("developer", "requests")}
            className="practice-link"
          >
            App outcomes <ArrowUpRight />
          </button>
        )}
        {kinds.map((k) =>
          data?.apps.includes(k) ? (
            <a key={k} href={appUrl(k)} target="_blank" rel="noreferrer">
              {apps[k].short}
              <ArrowUpRight />
            </a>
          ) : null,
        )}
        <button onClick={() => desk.jump("developer", "source-shopify")}>
          Shopify <ArrowUpRight />
        </button>
        <button onClick={() => desk.jump("developer", "source-huggingface")}>
          Hugging Face <ArrowUpRight />
        </button>
        {(!data?.ready || data.apps.length < 3) && (
          <button onClick={() => desk.load()}>
            <RefreshCw />
            Check apps
          </button>
        )}
      </div>
    </section>
  );
}
