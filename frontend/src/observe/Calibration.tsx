import { useData, type PageProps, RequestState } from "../operations/shared";
type Report = {
  calls: Array<{
    label: string;
    calls: number;
    unavailable: number;
    metered: number;
    priced: number;
    usd: number;
    input: number;
    output: number;
  }>;
  agreement: { compared: number; agree: number; misses: number[] };
};
export default function Calibration({ desk }: PageProps) {
  const { data, error } = useData<Report>("traces?lens=quality", desk);
  if (!data)
    return (
      <RequestState
        title="judgment usage"
        error={error}
        retry={() => desk.load()}
      />
    );
  const { compared, agree, misses } = data.agreement;
  return (
    <section className="wb-card wb-stack">
      <div className="wb-row">
        <h3>Additional model calls</h3>
        <small>All tasks · full workspace history</small>
      </div>
      <p>
        Recorded calls outside the run totals. Rules, manual edits and rescoring
        are free. Failed attempts without usage stay unpriced.
      </p>
      {data.calls.map((c) => (
        <div key={c.label} className="wb-row">
          <div>
            <b>{c.label}</b>
            <p>
              {c.calls} calls · {c.unavailable} without a valid result
            </p>
          </div>
          <div>
            <code>
              {c.metered
                ? c.input.toLocaleString() +
                  " in · " +
                  c.output.toLocaleString() +
                  " out"
                : "—"}
            </code>
            <p>{c.metered} metered</p>
          </div>
          <div>
            <b>{c.priced ? "$" + c.usd.toFixed(6) : "—"}</b>
            <p>{c.priced} priced</p>
          </div>
        </div>
      ))}
      <div className="wb-row">
        <h3>Human and judge agreement</h3>
        <b>
          {compared
            ? agree + " of " + compared + " ratings agree"
            : "No paired ratings yet"}
        </b>
      </div>
      <p>
        Rate a trace and request a rubric judgment to compare them. A good
        rating agrees with a latest complete judgment of at least 4 on every
        dimension and no unsupported claims. Agreement alone cannot verify
        accuracy.
      </p>
      {misses.length > 0 && (
        <div className="wb-row">
          <span>Recent disagreements</span>
          {misses.map((id) => (
            <button
              key={id}
              onClick={() => {
                desk.jump("traces", id);
              }}
            >
              Trace #{id}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
