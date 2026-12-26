/**
 * The fixed programme for the evening. Edit this file to change names, order
 * or departments. Program IDs are stored in the database, so keep them stable
 * once voting has started.
 */
export const departments = [
  { id: 'tech', name: '技术部' },
  { id: 'media', name: '网新部' },
  { id: 'outreach', name: '外联部' },
  { id: 'publicity', name: '宣传部' },
  { id: 'hr', name: '人事部' },
];

export const programs = [
  { id: 'jiangnan', order: 1, title: '江南', departmentId: 'tech', type: '合唱' },
  { id: 'wohuideng', order: 2, title: '我会等', departmentId: 'media', type: '合唱' },
  { id: 'longlidiansi', order: 3, title: '隆里电丝', departmentId: 'hr', type: '独唱' },
  { id: 'trouble-marker', order: 4, title: 'Trouble Marker', departmentId: 'outreach', type: '双人舞' },
  { id: 'womenlia', order: 5, title: '我们俩', departmentId: 'media', type: '' },
  { id: 'daoxiang', order: 6, title: '稻香', departmentId: 'tech', type: '合唱' },
  { id: 'zuixuanminzufeng', order: 7, title: '最炫民族风', departmentId: 'publicity', type: '合唱' },
];
