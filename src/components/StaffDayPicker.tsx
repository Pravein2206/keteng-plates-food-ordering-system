"use client";

export function StaffDayPicker({ id, date, today, onChange }: {
  id: string;
  date: string;
  today: string;
  onChange: (date: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-[#143f31]">
        Day
      </label>
      <input
        id={id}
        type="date"
        value={date}
        max={today}
        onChange={(event) => {
          const next = event.target.value;
          if (next && next <= today) onChange(next);
        }}
        className="mt-1 min-h-11 rounded-xl border border-[#d8d0c3] bg-white px-3 text-base text-[#143f31]"
      />
    </div>
  );
}
