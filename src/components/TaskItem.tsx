import React, { useState } from 'react';
import type { Task } from '../types';
import { supabase } from '../lib/supabase';
import { formatTime, relativeDay, anyToDateKey } from '../lib/date';

interface TaskItemProps {
  task: Task;
  onUpdate: (updatedTask: Task) => void;
  onDelete?: (taskId: string) => void;
}

const formatDue = (iso?: string): string => {
  const key = anyToDateKey(iso);
  if (!key) return '';
  const time = formatTime(iso);
  return time ? `${relativeDay(key)} · ${time}` : relativeDay(key);
};

export const TaskItem: React.FC<TaskItemProps> = ({ task, onUpdate, onDelete }) => {
  const [isSaving, setIsSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const toggleComplete = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isSaving) return;

    setIsSaving(true);
    setFailed(false);
    const next = !task.isCompleted;
    const optimisticTask = { ...task, isCompleted: next };

    // Flip immediately so the checkbox feels instant
    onUpdate(optimisticTask);

    try {
      const { error } = await supabase
        .from('tasks')
        .update({ is_completed: next })
        .eq('id', task.id);

      if (error) throw error;
    } catch (err) {
      console.error('Failed to update task', err);
      // Roll back on real DB error
      onUpdate(task);
      setFailed(true);
    } finally {
      setIsSaving(false);
    }
  };

  const isOverdue = !task.isCompleted && !!task.dueDate && new Date(task.dueDate) < new Date();

  return (
    <div
      className={`m-card m-card-interactive group relative flex items-stretch rounded-2xl overflow-hidden ${
        task.isCompleted ? 'opacity-70' : ''
      }`}
    >
      {/* Left Accent Stub Strip */}
      <div
        className={`w-2.5 shrink-0 border-r-2 border-m-line ${
          task.isCompleted
            ? 'bg-emerald-400'
            : isOverdue
              ? 'bg-neo-coral'
              : 'bg-neo-lime'
        }`}
      />

      <div className="flex-1 flex items-center gap-3 p-3.5 min-w-0">
        <button
          type="button"
          onClick={toggleComplete}
          disabled={isSaving}
          aria-pressed={task.isCompleted}
          aria-label={task.isCompleted ? 'Mark as not done' : 'Mark as done'}
          className={`flex size-7 shrink-0 items-center justify-center rounded-lg border-2 border-[#111111] transition-all duration-150 shadow-[2px_2px_0_#111111] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer ${
            task.isCompleted
              ? 'bg-neo-lime text-[#111111]'
              : isOverdue
                ? 'bg-neo-coral/20 hover:bg-neo-coral hover:text-white'
                : 'bg-m-surface hover:bg-neo-lime hover:text-[#111111]'
          } ${isSaving ? 'opacity-60' : ''}`}
        >
          {task.isCompleted && (
            <span className="material-symbols-outlined icon-filled text-[17px] leading-none">check</span>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <h4
            className={`truncate text-sm font-black uppercase tracking-tight ${
              task.isCompleted ? 'text-m-ink-3 line-through' : 'text-m-ink'
            }`}
          >
            {task.title}
          </h4>

          {(task.dueDate || task.description) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {task.dueDate && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border-2 border-[#111111] ${
                    task.isCompleted
                      ? 'bg-m-surface-2 text-m-ink-3'
                      : isOverdue
                        ? 'bg-neo-coral text-white'
                        : 'bg-neo-lime text-[#111111]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[12px] leading-none">
                    {isOverdue ? 'error' : 'schedule'}
                  </span>
                  {formatDue(task.dueDate)}
                </span>
              )}
              {task.description && (
                <span className="truncate text-xs font-semibold text-m-ink-3">{task.description}</span>
              )}
            </div>
          )}

          {failed && (
            <p className="mt-1.5 text-xs font-bold text-[#FF5C39]">
              Couldn’t save — check your connection and try again.
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {task.reminderTime && !task.isCompleted && (
            <span
              className="size-7 rounded-lg bg-neo-cobalt border-2 border-[#111111] text-white flex items-center justify-center"
              title="Reminder set"
            >
              <span className="material-symbols-outlined icon-filled text-[15px]">notifications</span>
            </span>
          )}

          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(task.id);
              }}
              title="Delete task"
              aria-label={`Delete task ${task.title}`}
              className="flex size-7 items-center justify-center rounded-lg border-2 border-transparent text-m-ink-3 transition-colors hover:border-[#111111] hover:bg-neo-coral hover:text-white"
            >
              <span className="material-symbols-outlined text-[17px]">delete</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
