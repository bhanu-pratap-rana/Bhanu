import {
  achievements,
  certifications,
  education,
  volunteer,
} from "@/lib/knowledge";

export function Background() {
  return (
    <section
      tabIndex={-1}
      id="background"
      className="section measure"
      aria-labelledby="background-title"
    >
      <h2 id="background-title" className="section-title">
        Background
      </h2>

      {/* Group labels are sub-heads (small, upper case, hairline above), so
          they never read like the item names under them. */}
      <h3 className="subhead">Education</h3>
      <ul className="mt-2">
        {education.map((entry) => (
          <li
            key={entry.degree}
            className="border-t border-hairline py-3 first:border-t-0 md:grid md:grid-cols-[15rem_minmax(0,46rem)] md:gap-8"
          >
            <p className="text-meta text-muted">{entry.period}</p>
            <p>
              <span className="text-item font-semibold">{entry.degree}</span>
              <span className="block text-meta text-muted">
                {entry.org}
                {entry.showScore ? `, ${entry.score}` : ""}
              </span>
            </p>
          </li>
        ))}
      </ul>

      <div className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="subhead">Certifications</h3>
          <ul className="mt-3 space-y-3 leading-[1.45]">
            {certifications.map((item) => (
              <li key={item.name}>
                <span className="text-item font-semibold">{item.name}</span>
                <span className="block text-meta text-muted">
                  {item.issuer}, {item.year}
                </span>
              </li>
            ))}
          </ul>
        </div>
        {/* The Best Paper Award is under Publications, with its paper. */}
        <div>
          <h3 className="subhead">Recognition</h3>
          <ul className="mt-3 space-y-3 leading-[1.45]">
            {achievements.map((item) => (
              <li key={item.title}>
                <span className="text-item font-semibold">{item.title}</span>
                <span className="block text-meta text-muted">
                  {item.by}
                  {item.year ? `, ${item.year}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h3 className="subhead mt-8">Volunteering</h3>
      <p className="mt-3">
        {volunteer.title}, {volunteer.org}
        <span className="block text-meta text-muted">{volunteer.period}</span>
      </p>
      <p className="mt-1 text-list text-muted">{volunteer.summary}</p>
    </section>
  );
}
