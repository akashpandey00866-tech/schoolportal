const fs = require('fs');
const content = fs.readFileSync('E:\\schoolportal\\frontend\\src\\attendance\\hooks\\useAttendance.js', 'utf8');
const fixed = content.replace(
'// Teacher Assigned Classes\nexport function useTeacherAssignedClasses() {\n  return useQuery({\n    queryKey: [\"attendance\", \"teacherAssignedClasses\"],\n    queryFn: attendanceApi.teacher.getAssignedClasses,\n    staleTime: 10 * 60 * 1000,\n  });\n}\n\n// ==================== ADMIN ATTENDANCE HOOKS ====================',
'// ==================== ADMIN ATTENDANCE HOOKS ===================='
);
fs.writeFileSync('E:\\schoolportal\\frontend\\src\\attendance\\hooks\\useAttendance.js', fixed);
console.log('Fixed second duplicate useTeacherAssignedClasses');