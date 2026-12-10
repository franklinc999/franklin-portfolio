import { GlassLink } from "@/components/Glass";
import { GAMES } from "@/lib/games";

type Props = {
  /** Heading level for the page the cards sit on. */
  as?: "h2" | "h3";
  lazy?: boolean;
  /** One short row of cards, each just a picture, a name and what kind of game it is. */
  compact?: boolean;
};

/** One picture-led card per game. */
export function GameCards({ as: Heading = "h3", lazy = false, compact = false }: Props) {
  const layout = compact ? "four" : GAMES.length === 1 ? "one" : "two";
  return (
    <div className={`card-grid ${layout}`}>
      {GAMES.map((game) => (
        <GlassLink key={game.slug} href={`/play/${game.slug}`} className={compact ? "shot shot-compact" : "shot"}>
          <span className="shot-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/assets/shots/${game.slug}.jpg`} alt={game.alt} width={1200} height={750} loading={lazy ? "lazy" : undefined} />
          </span>
          <div className="shot-body">
            <Heading className="h3">{game.name}</Heading>
            <p className="meta">{game.kind}</p>
            {!compact && (
              <>
                <p>{game.blurb}</p>
                <p className="meta">{game.needs}</p>
              </>
            )}
          </div>
        </GlassLink>
      ))}
    </div>
  );
}
