const { XMLParser } = require('fast-xml-parser');
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });
const xml = '<timetable><subjects><subject id="1" name="Math" short="M"/></subjects></timetable>';
console.log(JSON.stringify(parser.parse(xml), null, 2));
