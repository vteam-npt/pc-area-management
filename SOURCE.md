# แหล่งข้อมูลและการเปิดใช้งาน

- ขอบเขตอำเภอจาก Royal Thai Survey Department และ OCHA ROAP ผ่าน [geoBoundaries THA ADM2](https://www.geoboundaries.org/api/current/gbOpen/THA/ADM2/) ภายใต้ [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/). แปลงพิกัดเป็น SVG และคัดอำเภอใกล้เคียงสามเขต. เขตราชบุรีใช้ขอบเขตอำเภอเมืองราชบุรีระหว่างรอยืนยันพื้นที่ขาย.
- ใช้หลักออกแบบและตรวจงานจาก [RC’s Frontend Skill](https://github.com/RitvikChunamari/rcs-frontend-skill) ภายใต้สัญญาอนุญาต MIT. โค้ดเวอร์ชันนี้ใช้ HTML, CSS, SVG และ JavaScript.
- ฉากหลังแผนที่ `area-gradient.webp` เรนเดอร์เป็นภาพนิ่งจาก [ShaderGradient](https://github.com/ruucm/shadergradient) รุ่น 2.4.20 ด้วย waterPlane โทนน้ำเงินและม่วง. โลโก้ vivo มาจากไฟล์ที่ผู้ใช้แนบ.
- เปิด `index.html` สำหรับข้อมูลจริง. ข้อมูลจัดเก็บใน IndexedDB ตามเบราว์เซอร์และ origin. เมื่อยังไม่มีข้อมูลที่บันทึกในเวอร์ชันนี้ จะอ่านเฉพาะพนักงาน รูป พื้นที่ และร้านประจำจากเวอร์ชันเดิมบน origin เดียวกัน.
- รายงาน Excel เก็บยอดต่อพนักงานและวันที่ การบันทึกซ้ำวันเดิมจะแทนรายการเดิม. ยอดเงินวันนี้ของ vivo และ OPPO มาจากยอดเงินสะสมถึงวันรายงานลบยอดสะสมถึงเมื่อวานของแต่ละแบรนด์. ถ้าขาดยอดเมื่อวาน สามารถกรอกยอดสะสมถึงเมื่อวานได้เมื่อทราบ.
- Excel ใช้เป้าจากหน้าตั้งเป้ารายพนักงานแยกตามเดือนและ H1/H2. Avg/D คือเป้าของรอบหาร 15. Daily Diff คือยอด vivo ของวันลบ Avg/D.
