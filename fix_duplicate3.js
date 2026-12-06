const fs = require('fs');
const content = fs.readFileSync('E:\\schoolportal\\frontend\\src\\attendance\\hooks\\useAttendance.js', 'utf8');
const fixed = content.replace(
'// Attendance by Subject\nexport function useAttendanceBySubject(params) {\n  return useQuery({\n    queryKey: [\"attendance\", \"bySubject\", params],\n    queryFn: () => attendanceApi.teacher.getAttendanceBySubject(params),\n    enabled: !!params.classId && !!params.subjectId && !!params.fromDate && !!params.toDate,\n    staleTime: 5 * 60 * 1000,\n  });\n}\n\n// Teacher Assigned Classes',
'// Teacher Assigned Classes'
);
fs.writeFileSync('E:\\schoolportal\\frontend\\src\\attendance\\hooks\\useAttendance.js', fixed);
console.log('Fixed duplicate useAttendanceBySubject');