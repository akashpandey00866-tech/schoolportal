const fs = require('fs');
const content = fs.readFileSync('E:\\schoolportal\\frontend\\src\\attendance\\pages\\admin\\AdminAttendanceReports.jsx', 'utf8');
const lines = content.split('\n');
let openBraces = 0;
for (let i = 0; i < lines.length; i++) {
  let line = lines[i];
  for (let j = 0; j < line.length; j++) {
    if (line[j] === '{') openBraces++;
    if (line[j] === '}') openBraces--;
  }
  if (openBraces !== 0) {
    console.log('Line', i+1, ': openBraces =', openBraces, '|', lines[i].trim());
  }
}
console.log('Final open braces:', openBraces);