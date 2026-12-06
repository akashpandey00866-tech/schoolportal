const fs = require('fs');
const content = fs.readFileSync('E:\\schoolportal\\frontend\\src\\attendance\\components\\AttendanceSummaryCards.jsx', 'utf8');

// Replace the layouts object with functions
const fixed = content.replace(
`  // Layout configurations
  const layouts = {
    grid: (
      <div className={\`grid grid-cols-2 sm:grid-cols-4 gap-3 \${className}\`}>
        {percentageCard}
        {cards}
      </div>
    ),
    row: (
      <div className={\`flex flex-wrap gap-3 \${className}\`}>
        {percentageCard}
        {cards}
      </div>
    ),
    compact: (
      <div className={\`flex flex-wrap gap-2 \${className}\`}>
        <div className={\`flex-1 min-w-[140px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3\`}>
          <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Attendance</p>
          <p className={\`text-xl font-bold \${stats.attendancePercentage >= 75 ? 'text-emerald-600' : 'text-rose-600'} mt-0.5\`}>
            {stats.attendancePercentage}%
          </p>
        </div>
        {SUMMARY_CARDS.slice(1, 4).map(card => (
          <div key={card.key} className="flex-1 min-w-[100px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2">
            <p className="text-[9px] font-semibold text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className={\`text-lg font-bold mt-0.5 \${card.color}\`}>\${stats[card.key] || 0}</p>
          </div>
        ))}
      </div>
    )
  };
  
  return (`,
`  // Layout configurations
  const layouts = {
    grid: () => (
      <div className={\`grid grid-cols-2 sm:grid-cols-4 gap-3 \${className}\`}>
        {percentageCard}
        {cards}
      </div>
    ),
    row: () => (
      <div className={\`flex flex-wrap gap-3 \${className}\`}>
        {percentageCard}
        {cards}
      </div>
    ),
    compact: () => (
      <div className={\`flex flex-wrap gap-2 \${className}\`}>
        <div className={\`flex-1 min-w-[140px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3\`}>
          <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Attendance</p>
          <p className={\`text-xl font-bold \${stats.attendancePercentage >= 75 ? 'text-emerald-600' : 'text-rose-600'} mt-0.5\`}>
            {stats.attendancePercentage}%
          </p>
        </div>
        {SUMMARY_CARDS.slice(1, 4).map(card => (
          <div key={card.key} className="flex-1 min-w-[100px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2">
            <p className="text-[9px] font-semibold text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className={\`text-lg font-bold mt-0.5 \${card.color}\`}>\${stats[card.key] || 0}</p>
          </div>
        ))}
      </div>
    )
  };
  
  return (`);

fs.writeFileSync('E:\\schoolportal\\frontend\\src\\attendance\\components\\AttendanceSummaryCards.jsx', fixed);
console.log('Fixed AttendanceSummaryCards.jsx');