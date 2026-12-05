import React from 'react';
import { AtSign } from 'lucide-react';
import { Story, TaggedMember } from '../types/story';

interface TaggedMembersRowProps {
  story: Pick<Story, 'storyFormat' | 'taggedMembers'>;
  onOpenMemberWall?: (userId: string) => void;
  className?: string;
  compact?: boolean;
}

export function TaggedMembersRow({
  story,
  onOpenMemberWall,
  className = '',
  compact = false,
}: TaggedMembersRowProps) {
  if (story.storyFormat === 'roman') return null;
  const members: TaggedMember[] = story.taggedMembers ?? [];
  if (members.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${compact ? 'text-[11px]' : 'text-xs'} text-stone-600 dark:text-stone-300 ${className}`.trim()}
      aria-label="Membres identifiés dans cette confession"
    >
      <span className="inline-flex items-center gap-1 text-stone-500 dark:text-stone-400">
        <AtSign className="w-3 h-3 shrink-0" />
        <span>Avec</span>
      </span>
      {members.map((member) =>
        onOpenMemberWall ? (
          <button
            key={member.userId}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenMemberWall(member.userId);
            }}
            className="inline-flex items-center px-2 py-0.5 rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 text-[#1B365D] dark:text-sky-200 font-medium hover:border-[#1B365D] dark:hover:border-sky-400 transition-colors"
          >
            @{member.displayName}
          </button>
        ) : (
          <span
            key={member.userId}
            className="inline-flex items-center px-2 py-0.5 rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 text-[#1B365D] dark:text-sky-200 font-medium"
          >
            @{member.displayName}
          </span>
        )
      )}
    </div>
  );
}
