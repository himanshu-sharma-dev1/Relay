export type Profile = { model?: string; judge_model?: string; rubric?: string };
export function Profiles({
  models = [],
  current,
  change,
  judge,
}: {
  models?: string[];
  current: Profile;
  change: (profile: Profile) => void;
  judge: boolean;
}) {
  function options(model?: string) {
    return (
      <>
        {model && models.length > 0 && !models.includes(model) && (
          <option value={model} disabled>
            {model} · Historical
          </option>
        )}
        {models.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </>
    );
  }
  return (
    <div className="pj-profile">
      <div>
        <label>
          Generation model
          <select
            value={current.model || models[0] || ""}
            onChange={(e) =>
              change({
                model: e.target.value,
                ...(!judge &&
                current.judge_model &&
                !models.includes(current.judge_model)
                  ? { judge_model: "" }
                  : {}),
              })
            }
          >
            {options(current.model)}
          </select>
        </label>
        {judge && (
          <label>
            Judge model
            <select
              value={current.judge_model || ""}
              onChange={(e) => change({ judge_model: e.target.value })}
            >
              <option value="">Same as generation</option>
              {options(current.judge_model)}
            </select>
          </label>
        )}
      </div>
      {judge && (
        <label>
          Evaluation rubric
          <textarea
            rows={2}
            maxLength={500}
            placeholder="Score accuracy and grounding."
            value={current.rubric || ""}
            onChange={(e) => change({ rubric: e.target.value })}
          />
        </label>
      )}
    </div>
  );
}
