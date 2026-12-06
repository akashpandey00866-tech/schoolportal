const fs = require('fs');
const content = fs.readFileSync('E:\\schoolportal\\frontend\\src\\attendance\\pages\\student\\StudentAttendance.jsx', 'utf8');
const mainDivStart = content.indexOf('<div className="space-y-6 max-w-5xl">');
console.log('Main div starts at:', mainDivStart);
let openDivs = 0;
for (let i = mainDivStart; i < content.length; i++) {
  if (content.substring(i, i+4) === '<div' && content[i+4] !== '/' && content[i+4] !== '!') {
    openDivs++;
  }
  if (content.substring(i, i+6) === '</div>') {
    openDivs--;
    if (openDivs === 0) {
      console.log('Main div closes at:', i);
      console.log('Context:', content.substring(i-20, i+10));
      break;
    }
  }
}