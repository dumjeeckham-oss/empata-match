type Props = { mood?: "welcome" | "calm" | "rest" | "encourage" };

const moodCopy = {
  welcome: "반가워요",
  calm: "천천히",
  rest: "잠깐 쉬어요",
  encourage: "응원할게요",
};

export function HealingCharacter({ mood = "welcome" }: Props) {
  return (
    <div className="healing-character" role="img" aria-label={`동백 캐릭터, ${moodCopy[mood]}`}>
      <svg viewBox="0 0 160 150" aria-hidden="true">
        <circle cx="80" cy="80" r="57" fill="#f5e1df" />
        <path d="M30 100c18-13 29-16 50-16s32 3 50 16v30H30z" fill="#315d4c" opacity=".95" />
        <path d="M56 48c8-19 39-20 49 0 8 16 1 42-25 44-26-2-32-28-24-44Z" fill="#fffaf3" stroke="#315d4c" strokeWidth="3" />
        <path d="M64 51c5-13 28-17 39-3" fill="none" stroke="#d96b72" strokeWidth="7" strokeLinecap="round" />
        <circle cx="68" cy="70" r="3" fill="#35443b" /><circle cx="92" cy="70" r="3" fill="#35443b" />
        <path d="M72 82c5 5 11 5 16 0" fill="none" stroke="#d96b72" strokeWidth="3" strokeLinecap="round" />
        <path d="M27 86c-14-9-17-23-7-31 12-9 25 2 26 15" fill="#a8c3a0" stroke="#315d4c" strokeWidth="3" />
        <path d="M133 86c14-9 17-23 7-31-12-9-25 2-26 15" fill="#a8c3a0" stroke="#315d4c" strokeWidth="3" />
        <circle cx="80" cy="29" r="8" fill="#d96b72" /><circle cx="69" cy="35" r="7" fill="#d96b72" /><circle cx="91" cy="35" r="7" fill="#d96b72" />
      </svg>
      <span>{moodCopy[mood]}</span>
    </div>
  );
}
