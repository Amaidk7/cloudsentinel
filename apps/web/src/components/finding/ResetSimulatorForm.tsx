"use client";

import { resetSimulatorAction } from "@/app/(dashboard)/settings/actions";
import ActionForm from "./ActionForm";

export default function ResetSimulatorForm() {
  return (
    <ActionForm action={resetSimulatorAction} submitLabel="Reset demo cloud" pendingLabel="Resetting…" tone="quiet">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" className="mt-1" />
        <span>I understand this removes all simulated fixes. Findings come back on the next scan.</span>
      </label>
    </ActionForm>
  );
}
