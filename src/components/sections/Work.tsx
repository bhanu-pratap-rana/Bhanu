import Link from "next/link";
import { AskButton } from "@/components/chat/AskButton";
import { PulledMark } from "@/components/chat/PulledMark";
import { firstPerson } from "@/components/sections/display";
import { PipelineDiagram } from "@/components/sections/PipelineDiagram";
import { ProjectCover, ProjectThumb } from "@/components/sections/ProjectMedia";
import {
  getProjectDetail,
  moreWork,
  projects,
  type Project,
} from "@/lib/knowledge";
import { coverMedia, projectLinks, thumbMedia } from "@/lib/project-media";

// The featured projects carry the full entry; the shorter list below them
// ("More work") keeps only what a scan needs (notes live on the detail
// page). Both tiers sit on the same 15rem + 46rem grid in the same display
// face, a size step apart, with the same links in the same order (preview,
// code, details, ask), so the second list reads as a smaller sibling.
type Variant = "featured" | "compact";

function ProjectLinks({ project }: Readonly<{ project: Project }>) {
  const prompt =
    getProjectDetail(project)?.prompt ?? `Tell me about ${project.name}.`;

  // Live app -> demo -> code -> details -> ask (src/lib/project-media.ts).
  return (
    <ul className="mt-2 flex flex-wrap items-center gap-x-5 text-list">
      {projectLinks(project).map((link) => (
        <li key={link.kind}>
          {link.external ? (
            <a
              href={link.href}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={link.ariaLabel}
              className="link tap inline-flex items-center"
            >
              {link.label}
            </a>
          ) : (
            <Link
              href={link.href}
              aria-label={link.ariaLabel}
              className="link tap inline-flex items-center"
            >
              {link.label}
            </Link>
          )}
        </li>
      ))}
      <li>
        <AskButton
          question={prompt}
          label={`Ask the copilot about ${project.name}`}
        >
          <span className="link">Ask the copilot</span>
        </AskButton>
      </li>
    </ul>
  );
}

function Body({
  project,
  variant,
}: Readonly<{ project: Project; variant: Variant }>) {
  return (
    <>
      <p>{project.summary}</p>
      <p className="mt-2 text-meta text-muted">{project.stack.join(", ")}</p>
      {/* A card keeps a note only when it qualifies a link the card shows
          (e.g. "the hosted link shows the interface only"); every other
          caveat lives on the detail page. */}
      {variant === "featured" && project.note && (project.demoUrl || project.liveUrl) ? (
        <p className="mt-2 text-meta text-muted">{project.note}</p>
      ) : null}
      {project.pipeline ? <PipelineDiagram steps={project.pipeline} /> : null}
      <ProjectLinks project={project} />
    </>
  );
}

/** A featured project's 16:10 cover, only when it has media. */
function Cover({ project }: Readonly<{ project: Project }>) {
  const media = coverMedia(project);
  return media ? <ProjectCover media={media} projectName={project.name} /> : null;
}

/** The title column: name and where the work was done (first person). */
function TitleColumn({
  project,
  variant,
}: Readonly<{ project: Project; variant: Variant }>) {
  return (
    <>
      <h3
        className={
          variant === "featured" ? "display text-display-m" : "display text-title-display"
        }
      >
        {project.name}
        <PulledMark ids={[project.kbId]} />
      </h3>
      <p className="mt-2 text-balance text-meta leading-[1.4] text-muted max-md:mb-3">
        {firstPerson(project.attribution)}
      </p>
    </>
  );
}

/** A listed project's row; a 64px thumbnail beside its title only when it has media. */
function CompactRow({ project }: Readonly<{ project: Project }>) {
  const thumb = thumbMedia(project);
  return (
    <>
      <div className={thumb ? "flex items-start gap-4" : undefined}>
        {thumb ? <ProjectThumb media={thumb} /> : null}
        <div className="min-w-0 flex-1">
          <TitleColumn project={project} variant="compact" />
        </div>
      </div>
      <div>
        <Body project={project} variant="compact" />
      </div>
    </>
  );
}

const ROW_GRID = "md:grid md:grid-cols-[15rem_minmax(0,46rem)] md:gap-8";

export function Work() {
  const listed = projects.filter((project) => project.listed);
  const featured = listed.filter((project) => project.featured);
  const rest = listed.filter((project) => !project.featured);

  return (
    <section id="work" tabIndex={-1} className="section measure" aria-labelledby="work-title">
      <h2 id="work-title" className="section-title">
        Work
      </h2>

      <ul>
        {featured.map((project) => (
          <li
            key={project.slug}
            id={`work-${project.slug}`}
            tabIndex={-1}
            className={`border-t border-hairline py-6 first:border-t-0 first:pt-0 ${ROW_GRID}`}
          >
            <div>
              <Cover project={project} />
              <TitleColumn project={project} variant="featured" />
            </div>
            <div>
              <Body project={project} variant="featured" />
            </div>
          </li>
        ))}
      </ul>

      {rest.length > 0 ? (
        <>
          {/* A label for the list, not a heading: the rows keep their h3s
              beside the featured ones. */}
          <p id="work-more-title" className="subhead mt-6">
            More work
          </p>
          <ul aria-labelledby="work-more-title">
            {rest.map((project) => (
              <li
                key={project.slug}
                id={`work-${project.slug}`}
                tabIndex={-1}
                className={`border-b border-hairline py-5 ${ROW_GRID}`}
              >
                <CompactRow project={project} />
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <p id="work-more" tabIndex={-1} className="mt-5 text-list text-muted">
        Smaller public work:{" "}
        {moreWork.map((item, index) => (
          <span key={item.href}>
            {index > 0 ? ", " : ""}
            {item.href.startsWith("/") ? (
              <Link href={item.href} className="link text-ink">
                {item.label}
              </Link>
            ) : (
              <a
                href={item.href}
                target="_blank"
                rel="noreferrer noopener"
                className="link text-ink"
              >
                {item.label}
              </a>
            )}
          </span>
        ))}
        .
      </p>
    </section>
  );
}
