import {
  CircleCheck,
  CircleDashed,
  CirclePause,
  ClipboardCheck,
  PackageCheck,
  Send,
  type LucideIcon,
} from "lucide-react";
import { stageNames, type Stage, type Summary } from "../shared/orders";

const stageIcons: Record<Stage, LucideIcon> = {
  RECEIVED: CircleDashed,
  DOCS_CHECKED: ClipboardCheck,
  SUBMITTED: Send,
  ISSUED: CircleCheck,
  DELIVERED: PackageCheck,
  ON_HOLD: CirclePause,
};
export function StageLabel({ stage }: { stage: Stage }) {
  const Icon = stageIcons[stage];
  return (
    <span className={"stage " + stage}>
      <Icon size={16} />
      {stageNames[stage]}
    </span>
  );
}
export function Status({ order }: { order: Summary }) {
  return <span className={"pill " + order.status.toLowerCase().replace(" ", "-")}>{order.status}</span>;
}
