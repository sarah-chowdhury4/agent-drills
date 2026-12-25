import { TextField } from "./text-field";

/** A few words on the left, and the agent in a dark panel on the right (not on narrow screens). */
export function Split({ children }: { children: React.ReactNode }) {
  return (
    <div className="split split-tall">
      <div className="split-text">{children}</div>
      <div className="split-art dk hidden min-[861px]:block">
        <TextField alone />
      </div>
    </div>
  );
}

export function SplitPage({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex-1">
      <Split>{children}</Split>
    </main>
  );
}
