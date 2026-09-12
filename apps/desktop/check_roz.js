const fs = require('fs');
const files = [
  'D:\\Telegram yuklanishlar\\2026_2027_dars_jadvali_1_yarim_yillik_1_kurs_03_09_2026_9_база.roz',
  'D:\\Telegram yuklanishlar\\2026_2027_dars_jadvali_1_yarim_yillik_1_kurs_03_09_2026_9_база (2).XML.roz'
];

for (const f of files) {
  try {
    const fd = fs.openSync(f, 'r');
    const buffer = Buffer.alloc(100);
    fs.readSync(fd, buffer, 0, 100, 0);
    fs.closeSync(fd);
    console.log(`File: ${f}`);
    console.log(`Hex: `, buffer.toString('hex'));
    console.log(`ASCII: `, buffer.toString('ascii'));
    console.log('---');
  } catch(e) {
    console.log(`Failed to read ${f}`);
  }
}
