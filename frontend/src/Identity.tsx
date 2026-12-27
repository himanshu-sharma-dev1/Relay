import {
  CheckCheck,
  AlertTriangle,
  CircleDashed,
  Copy,
  HelpCircle,
  Unplug,
} from "lucide-react";
import { labels, type Status } from "./api";

const icons = {
  verified: CheckCheck,
  mismatch: AlertTriangle,
  missing: Unplug,
  unknown: HelpCircle,
  duplicate: Copy,
  pending: CircleDashed,
};
export function Tag({ status }: { status: Status }) {
  const Icon = icons[status];
  return (
    <span className={"tag " + status}>
      <Icon />
      {labels[status]}
    </span>
  );
}
export function Brand() {
  return (
    <div className="brand">
      <img src="/static/relay.svg" alt="" width={33} height={33} />
      <b>Relay</b>
    </div>
  );
}
