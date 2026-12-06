import type { PipelineStep } from "@/lib/knowledge";

// A flat-top hexagon, the site mark's geometry, in a 14 x 12 box.
const HEX = "13.5,6 10.25,11.4 3.75,11.4 0.5,6 3.75,0.6 10.25,0.6";

function Hex() {
  return (
    <svg
      className="pipeline-hex"
      width="14"
      height="12"
      viewBox="0 0 14 12"
      aria-hidden="true"
      focusable="false"
    >
      <polygon points={HEX} />
    </svg>
  );
}

/**
 * Home, laptops only (globals.css hides it below 64rem): a project's parts
 * as one 44px row of small hex nodes joined by hairlines, between the stack
 * line and the links. Parts of a system, not a data flow, so no arrowheads.
 * Decorative (aria-hidden): the stack line beside it names the tools, and
 * the project page lists each part with what it does.
 */
export function PipelineDiagram({ steps }: Readonly<{ steps: readonly PipelineStep[] }>) {
  return (
    <div className="pipeline-row" aria-hidden="true" data-pipeline-diagram="">
      {steps.map((step, index) => (
        <span key={step.node} className="contents">
          {index > 0 ? <span className="pipeline-link" /> : null}
          <span className="pipeline-node">
            <Hex />
            <span className="pipeline-node-label">{step.node}</span>
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * Project page: the same parts as a list (the text a screen reader reads),
 * each with a hex marker on one vertical connector instead of a number.
 */
export function PipelineList({
  steps,
  labelledBy,
}: Readonly<{ steps: readonly PipelineStep[]; labelledBy?: string }>) {
  return (
    <ol className="pipeline-list" aria-labelledby={labelledBy}>
      {steps.map((step) => (
        <li key={step.node} className="pipeline-step">
          <span className="pipeline-step-mark">
            <Hex />
          </span>
          <span className="font-semibold">{step.node}</span>
          <span className="text-list leading-[1.5] text-muted max-md:col-start-2">
            {step.detail}
          </span>
        </li>
      ))}
    </ol>
  );
}
