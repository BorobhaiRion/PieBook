import { guessTotal, middleGuess, valueAt, withUnit, type Counts, type Guess } from "@/lib/guess";

const BINS = 25;

/** The slider again, now with the real number, the reader's own guess and everyone else's. */
export default function GuessScale({ guess, answer, counts, mine }: { guess: Guess; answer: number; counts: Counts; mine?: number }) {
  const at = (v: number) => ((v - guess.low) / (guess.high - guess.low)) * 100;
  const middle = counts && middleGuess(guess, counts);
  const bins = Array.from({ length: BINS }, () => 0);
  for (const [slot, n] of Object.entries(counts ?? {})) bins[Math.min(BINS - 1, Math.floor((at(valueAt(guess, Number(slot))) / 100) * BINS))] += n;
  const tallest = Math.max(...bins, 1);
  const say = (v: number) => withUnit(v, guess.unit);
  const marks = [
    { label: "Real number", value: answer, dot: "bg-brand" },
    ...(mine === undefined ? [] : [{ label: "Your guess", value: mine, dot: "bg-ink" }]),
    ...(middle === null ? [] : [{ label: "Readers' middle guess", value: middle, dot: "border-2 border-ink bg-white" }]),
  ];

  return (
    <div>
      <div aria-hidden className="px-2">
        {counts && (
          <div className="flex h-16 items-end gap-px">
            {bins.map((n, i) => <span key={i} className="flex-1 bg-[#9dc3ee]" style={{ height: `${(n / tallest) * 100}%` }} />)}
          </div>
        )}
        <div className="relative h-1 bg-ink">
          {/* The real number last, so it lies on top when a guess is right. */}
          {[...marks].reverse().map((m) => (
            <span key={m.label} className={`guess-mark absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-wash ${m.dot}`} style={{ left: `${at(m.value)}%` }} />
          ))}
        </div>
        <div className="mt-3 flex justify-between text-xs text-muted tabular-nums"><span>{say(guess.low)}</span><span>{say(guess.high)}</span></div>
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        {marks.map((m) => (
          <div key={m.label} className="flex items-center gap-2">
            <span aria-hidden className={`size-3 shrink-0 rounded-full ${m.dot}`} />
            <dt className="text-muted">{m.label}</dt>
            <dd className="font-semibold tabular-nums">{say(m.value)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted">
        {counts ? `From ${guessTotal(counts).toLocaleString("en-GB")} guesses on PieBook. Anyone can take part, so this is not a scientific poll.` : "What other readers guessed appears here after 20 guesses."}
      </p>
    </div>
  );
}
