interface SystemPulseProps {
  isThinking: boolean;
  hasRunningAgent: boolean;
  accentColor: string;
}

/**
 * Top 3px ambient status bar ported from codeWithNitish01/OpenUltron's SystemPulse.tsx.
 * Priority: agent-active > inferencing > idle.
 */
export function SystemPulse({
  isThinking,
  hasRunningAgent,
  accentColor,
}: SystemPulseProps) {
  const activeColor = hasRunningAgent ? '#b388ff' : isThinking ? accentColor : 'transparent';

  if (!isThinking && !hasRunningAgent) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-0 right-0 top-0 z-50 h-[2px]"
        style={{
          backgroundImage: `linear-gradient(90deg, transparent 8%, ${accentColor}30 40%, ${accentColor}30 60%, transparent 92%)`,
        }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed left-0 right-0 top-0 z-50 h-[3px] animate-pulse"
      style={{
        backgroundImage: `linear-gradient(90deg, transparent 4%, ${activeColor} 35%, ${activeColor} 65%, transparent 96%)`,
      }}
    />
  );
}
