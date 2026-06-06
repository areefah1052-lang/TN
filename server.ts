/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { UserRole, User, Medication, IntakeLog, IntakeStatus, CaregiverAlert } from "./src/types.js";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize server-side Gemini AI client (only if key is available)
let ai: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Simple JSON database file path
const DB_FILE = path.join(process.cwd(), "db.json");

// Default Mock Data for rich initial experience
const DEFAULT_PATIENT_ID = "patient-grandpa";
const DEFAULT_CAREGIVER_ID = "caregiver-nim";

const initialUsers: User[] = [
  { id: DEFAULT_PATIENT_ID, username: "คุณตา ประสิทธิ์", role: UserRole.PATIENT, patientName: "คุณตา ประสิทธิ์", caregiverPhone: "+66891234567" },
  { id: DEFAULT_CAREGIVER_ID, username: "คุณนิ่ม", role: UserRole.CAREGIVER, patientsManaged: [DEFAULT_PATIENT_ID] }
];

const initialMedications: Medication[] = [
  {
    id: "med-pressure",
    userId: DEFAULT_PATIENT_ID,
    name: "ยาลดความดันโลหิต (Amlodipine)",
    times: ["08:00"],
    quantity: 1,
    unit: "เม็ด",
    description: "ทานหลังอาหารเช้าทันที (ป้องกันอาการวิงเวียน)",
    remainingQuantity: 24
  },
  {
    id: "med-diabetes",
    userId: DEFAULT_PATIENT_ID,
    name: "ยาเบาหวาน (Metformin)",
    times: ["08:00", "18:00"],
    quantity: 1,
    unit: "เม็ด",
    description: "ทานพร้อมอาหารหรือหลังอาหารทันทีเพื่อลดผลข้างเคียงต่อระบบอาหารหลังอาหารเช้าและเย็น",
    remainingQuantity: 48
  },
  {
    id: "med-vitamins",
    userId: DEFAULT_PATIENT_ID,
    name: "วิตามินบีรวมบำรุงประสาท",
    times: ["12:00"],
    quantity: 1,
    unit: "เม็ด",
    description: "ทานหลังอาหารกลางวันเพื่อเพิ่มการดูดซึม",
    remainingQuantity: 30
  }
];

// Helper to generate logs for previous 7 days to make charts full and rich
const generateMockLogs = (): IntakeLog[] => {
  const logs: IntakeLog[] = [];
  const times = ["08:00", "12:00", "18:00"];
  
  // Historical data for 7 days
  for (let i = 7; i >= 1; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split("T")[0];

    // Day 1-7 log patterns (mostly compliant, some missed)
    initialMedications.forEach(med => {
      med.times.forEach(time => {
        let status = IntakeStatus.TAKEN_ON_TIME;
        let takenAt: string | null = `${dateStr}T${time}:05.000Z`;
        
        // Let's add some realistic adherence anomalies
        if (i === 3 && time === "18:00") {
          status = IntakeStatus.MISSED;
          takenAt = null;
        } else if (i === 5 && time === "12:00") {
          status = IntakeStatus.TAKEN_LATE;
          takenAt = `${dateStr}T13:45.000Z`;
        } else if (i === 1 && time === "08:00" && med.id === "med-pressure") {
          status = IntakeStatus.TAKEN_ON_TIME;
          takenAt = `${dateStr}T08:02.000Z`;
        }

        logs.push({
          id: `log-${med.id}-${dateStr}-${time.replace(":", "")}`,
          userId: DEFAULT_PATIENT_ID,
          medicationId: med.id,
          medicationName: med.name,
          scheduledTime: time,
          date: dateStr,
          takenAt,
          status
        });
      });
    });
  }
  return logs;
};

// Caregiver initial alerts
const initialAlerts: CaregiverAlert[] = [
  {
    id: "alert-1",
    patientId: DEFAULT_PATIENT_ID,
    patientName: "คุณตา ประสิทธิ์",
    medicationName: "ยาเบาหวาน (Metformin)",
    scheduledTime: "18:00",
    timeMissed: "18:30 (ไม่พบประวัติการเปิดกล่องยา)",
    resolved: false
  }
];

// Database state
let users: User[] = [];
let medications: Medication[] = [];
let intakeLogs: IntakeLog[] = [];
let alerts: CaregiverAlert[] = [];

// Load from fs or initialize
const loadDB = () => {
  try {
    if (fs.existsSync(DB_FILE)) {
      const dbContent = JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
      users = dbContent.users || initialUsers;
      medications = dbContent.medications || initialMedications;
      intakeLogs = dbContent.intakeLogs || generateMockLogs();
      alerts = dbContent.alerts || initialAlerts;
    } else {
      users = initialUsers;
      medications = initialMedications;
      intakeLogs = generateMockLogs();
      alerts = initialAlerts;
      saveDB();
    }
  } catch (err) {
    console.error("Error loading JSON database, using in-memory state", err);
    users = initialUsers;
    medications = initialMedications;
    intakeLogs = generateMockLogs();
    alerts = initialAlerts;
  }
};

const saveDB = () => {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify({ users, medications, intakeLogs, alerts }, null, 2), "utf-8");
  } catch (err) {
    console.error("Error saving to database file", err);
  }
};

loadDB();

// ---------------- API ENDPOINTS ----------------

// 1. Authentication
app.post("/api/auth/login", (req, res) => {
  const { username, role, isRegistering, caregiverPhone } = req.body;
  if (!username) {
    return res.status(400).json({ error: "กรุณาระบุชื่อผู้ใช้งาน" });
  }

  // Look for existing user
  let user = users.find(u => u.username.toLowerCase() === username.toLowerCase());

  if (isRegistering) {
    if (user) {
      return res.status(400).json({ error: "ชื่อผู้ใช้นี้ถูกใช้งานแล้ว" });
    }
    const newId = `user-${Date.now()}`;
    user = {
      id: newId,
      username,
      role: role || UserRole.PATIENT,
      patientName: username,
      caregiverPhone: caregiverPhone || ""
    };
    if (user.role === UserRole.CAREGIVER) {
      user.patientsManaged = [DEFAULT_PATIENT_ID]; // Auto connect to Grandpa to make testable
    }
    users.push(user);
    saveDB();
    return res.json({ success: true, user });
  }

  if (!user) {
    // If not exists and simply logging in, registers automatically or return default patient for easy testing
    if (username.toLowerCase().includes("grandpa") || username.includes("ประสิทธิ์")) {
      user = users.find(u => u.id === DEFAULT_PATIENT_ID);
    } else if (username.toLowerCase().includes("nim") || username.includes("นิ่ม")) {
      user = users.find(u => u.id === DEFAULT_CAREGIVER_ID);
    } else {
      // Auto register patient
      const newId = `user-${Date.now()}`;
      user = {
        id: newId,
        username,
        role: role || UserRole.PATIENT,
        patientName: username,
        caregiverPhone: caregiverPhone || ""
      };
      users.push(user);
      saveDB();
    }
  }

  return res.json({ success: true, user });
});

// 2. Medications CRUD
app.get("/api/medications/:userId", (req, res) => {
  const { userId } = req.params;
  const userMeds = medications.filter(m => m.userId === userId);
  res.json(userMeds);
});

app.post("/api/medications", (req, res) => {
  const { userId, name, times, quantity, unit, description, remainingQuantity } = req.body;
  if (!userId || !name || !times || !Array.isArray(times) || times.length === 0) {
    return res.status(400).json({ error: "ข้อมูลสุมชื่อยาและเวลากินยาไม่ถูกต้อง" });
  }

  const newMed: Medication = {
    id: `med-${Date.now()}`,
    userId,
    name,
    times,
    quantity: Number(quantity) || 1,
    unit: unit || "เม็ด",
    description: description || "",
    remainingQuantity: Number(remainingQuantity) || 30
  };

  medications.push(newMed);
  saveDB();
  res.json(newMed);
});

app.put("/api/medications/:id", (req, res) => {
  const { id } = req.params;
  const { name, times, quantity, unit, description, remainingQuantity } = req.body;

  const medIndex = medications.findIndex(m => m.id === id);
  if (medIndex === -1) {
    return res.status(404).json({ error: "ไม่พบข้อมูลยา" });
  }

  medications[medIndex] = {
    ...medications[medIndex],
    name: name || medications[medIndex].name,
    times: times || medications[medIndex].times,
    quantity: quantity !== undefined ? Number(quantity) : medications[medIndex].quantity,
    unit: unit || medications[medIndex].unit,
    description: description !== undefined ? description : medications[medIndex].description,
    remainingQuantity: remainingQuantity !== undefined ? Number(remainingQuantity) : medications[medIndex].remainingQuantity
  };

  saveDB();
  res.json(medications[medIndex]);
});

app.delete("/api/medications/:id", (req, res) => {
  const { id } = req.params;
  const initialLength = medications.length;
  medications = medications.filter(m => m.id !== id);
  if (medications.length === initialLength) {
    return res.status(404).json({ error: "ไม่พบข้อมูลยาสำหรับลบ" });
  }
  saveDB();
  res.json({ success: true });
});

// 3. Intake Logging & Status Updating
app.get("/api/logs/:userId", (req, res) => {
  const { userId } = req.params;
  const userLogs = intakeLogs.filter(l => l.userId === userId);
  res.json(userLogs);
});

// Complete taking pill
app.post("/api/logs/take", (req, res) => {
  const { userId, medicationId, scheduledTime, date, status } = req.body;
  if (!userId || !medicationId || !scheduledTime || !date) {
    return res.status(400).json({ error: "พารามิเตอร์ไม่ครบถ้วน" });
  }

  // Deduct capsule count
  const med = medications.find(m => m.id === medicationId);
  if (med && med.remainingQuantity > 0) {
    med.remainingQuantity = Math.max(0, med.remainingQuantity - med.quantity);
  }

  // Create or update intake log
  const logId = `log-${medicationId}-${date}-${scheduledTime.replace(":", "")}`;
  const existingLogIndex = intakeLogs.findIndex(l => l.id === logId);

  const takenAtStr = new Date().toISOString();
  
  if (existingLogIndex !== -1) {
    intakeLogs[existingLogIndex].status = status || IntakeStatus.TAKEN_ON_TIME;
    intakeLogs[existingLogIndex].takenAt = takenAtStr;
  } else {
    intakeLogs.push({
      id: logId,
      userId,
      medicationId,
      medicationName: med ? med.name : "ยาปริศนา",
      scheduledTime,
      date,
      takenAt: takenAtStr,
      status: status || IntakeStatus.TAKEN_ON_TIME
    });
  }

  // If there was an active alert for this missed pill, resolve it
  alerts = alerts.map(a => {
    if (a.patientId === userId && a.medicationName === (med ? med.name : "")) {
      return { ...a, resolved: true };
    }
    return a;
  });

  saveDB();
  res.json({ success: true, log: intakeLogs.find(l => l.id === logId), remainingMedLevel: med ? med.remainingQuantity : null });
});

// Simulate missing/skipping pill (triggers caregiver emergency flag)
app.post("/api/logs/miss", (req, res) => {
  const { userId, medicationId, scheduledTime, date } = req.body;
  if (!userId || !medicationId || !scheduledTime || !date) {
    return res.status(400).json({ error: "พารามิเตอร์ไม่ครบถ้วน" });
  }

  const med = medications.find(m => m.id === medicationId);
  const patient = users.find(u => u.id === userId);
  const patientName = patient ? patient.patientName || patient.username : "ผู้ป่วย";

  const logId = `log-${medicationId}-${date}-${scheduledTime.replace(":", "")}`;
  const existingLogIndex = intakeLogs.findIndex(l => l.id === logId);

  if (existingLogIndex !== -1) {
    intakeLogs[existingLogIndex].status = IntakeStatus.MISSED;
    intakeLogs[existingLogIndex].takenAt = null;
  } else {
    intakeLogs.push({
      id: logId,
      userId,
      medicationId,
      medicationName: med ? med.name : "ยาไม่ระบุ",
      scheduledTime,
      date,
      takenAt: null,
      status: IntakeStatus.MISSED
    });
  }

  // Store alert for caregiver
  const alertId = `alert-${Date.now()}`;
  const nowStr = new Date().toLocaleTimeString("th-TH", { hour: '2-digit', minute: '2-digit' });
  const newAlert: CaregiverAlert = {
    id: alertId,
    patientId: userId,
    patientName,
    medicationName: med ? med.name : "ยาไม่ระบุ",
    scheduledTime,
    timeMissed: `${nowStr}น. (เกินเวลาที่กำหนด 15 นาที และไม่มีการตอบรับบนตัวเครื่อง)`,
    resolved: false
  };

  alerts.push(newAlert);
  saveDB();
  res.json({ success: true, alert: newAlert });
});

// 4. Caregiver Alert Operations
app.get("/api/caregiver/alerts", (req, res) => {
  res.json(alerts);
});

app.post("/api/caregiver/resolve-alert", (req, res) => {
  const { alertId } = req.body;
  if (!alertId) {
    return res.status(400).json({ error: "ขาดรหัส Alert" });
  }

  const alertIndex = alerts.findIndex(a => a.id === alertId);
  if (alertIndex !== -1) {
    alerts[alertIndex].resolved = true;
    saveDB();
    return res.json({ success: true, alert: alerts[alertIndex] });
  }
  res.status(404).json({ error: "ไม่พบรหัสแจ้งเตือน" });
});

// Route to get a patient's details for caregiver view
app.get("/api/caregiver/patients/:caregiverId", (req, res) => {
  const { caregiverId } = req.params;
  const caregiver = users.find(u => u.id === caregiverId);
  if (!caregiver) {
    return res.status(404).json({ error: "ไม่พบผู้ดูแลระบบ" });
  }

  const patientIds = caregiver.patientsManaged || [DEFAULT_PATIENT_ID];
  const managedPatients = users.filter(u => patientIds.includes(u.id));

  const detailedPatients = managedPatients.map(patient => {
    const pMeds = medications.filter(m => m.userId === patient.id);
    const pLogs = intakeLogs.filter(l => l.userId === patient.id);
    const pAlerts = alerts.filter(a => a.patientId === patient.id && !a.resolved);

    return {
      id: patient.id,
      name: patient.patientName || patient.username,
      caregiverPhone: patient.caregiverPhone || "",
      medications: pMeds,
      logs: pLogs,
      activeAlertsCount: pAlerts.length,
      activeAlerts: pAlerts
    };
  });

  res.json(detailedPatients);
});

// 5. AI Analytics powered by Gemini 3.5-flash
app.post("/api/ai/analytics/:userId", async (req, res) => {
  const { userId } = req.params;

  const patient = users.find(u => u.id === userId);
  const pMeds = medications.filter(m => m.userId === userId);
  const pLogs = intakeLogs.filter(l => l.userId === userId);

  const name = patient ? patient.patientName || patient.username : "คุณตา ประสิทธิ์";

  // Calculate compliance statistics
  const total = pLogs.length;
  const onTime = pLogs.filter(l => l.status === IntakeStatus.TAKEN_ON_TIME).length;
  const late = pLogs.filter(l => l.status === IntakeStatus.TAKEN_LATE).length;
  const missed = pLogs.filter(l => l.status === IntakeStatus.MISSED).length;
  const complianceRate = total > 0 ? Math.round(((onTime + late) / total) * 100) : 100;

  let aiRecommendation = "ไม่พบประวัติการรับประทานยาเพียงพอในการสรุปผล กรุณาทานยาให้ตรงเวลาเพื่อสร้างบันทึก";

  if (ai) {
    try {
      const prompt = `
คุณเป็นผู้เชี่ยวชาญด้านการแพทย์และระบบจัดการยากล่องอัจฉริยะ (Smart Pill Box Advisor) 
กรุณาทำหน้าที่วิเคราะห์สถิติพฤติกรรมการทานยาของผู้ป่วยสูงอายุ เพื่อแนะนำและสรุปผลให้แก่ผู้ป่วยและผู้ดูแล 

ข้อมูลผู้ป่วย:
- ชื่อ: ${name}
- ยาปัจจุบันที่ต้องรับประทาน:
${pMeds.map(m => `  • ${m.name} (ทานวันละ ${m.times.length} ครั้ง เวลา: ${m.times.join(", ")}, รายละเอียด: ${m.description || "ไม่มี"})`).join("\n")}

ประวัติการทานยาย้อนหลัง 7 วัน:
- จำนวนบันทึกทั้งหมด: ${total} ครั้ง
- ทานตรงเวลา (Taken On Time): ${onTime} ครั้ง
- ทานช้ากว่ากำหนด (Taken Late): ${late} ครั้ง
- ลืมทานยา/ไม่ตอบสนอง (Missed): ${missed} ครั้ง
- อัตราความร่วมมือการทานยา (Adherence Rate): ${complianceRate}%

กรุณาสรุปข้อมูลและให้ข้อเสนอแนะในการปรับปรุงพฤติกรรมในฟอร์แมตภาษาไทยที่สุภาพ อบอุ่น มีขนาดกระชับ และเข้าใจง่ายสำหรับผู้สูงอายุและผู้ดูแล 
แบ่งเนื้อหาเป็น 3 หัวข้อหลัก:
1. "🎯 บทวิเคราะห์พฤติกรรม": สรุปความมีระเบียบในการกินยา และยารายการใดที่ลืมบ่อยที่สุด
2. "💡 คำแนะนำทางการแพทย์ & ความปลอดภัย": ข้อแนะนำเรื่องความปลอดภัย เช่น การกินยาให้ตรงเวลาตามประเภทของยานั้นๆ หรือสัญญาณอันตรายเมื่อลืมทาน
3. "🌟 พัฒนาการ & การปรับปรุง": วิธีการปรับปรุงตัว เช่น ปรับตั้งเวลาปลุกให้สม่ำเสมอ หรือเคล็ดลับช่วยจำสำหรับผู้สูงอายุที่มีอาการสมองเสื่อม

เขียนด้วยคำพูดอบอุ่นและให้กำลังใจผู้สูงอายุ
`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt
      });

      if (response && response.text) {
        aiRecommendation = response.text;
      }
    } catch (err) {
      console.error("Error communicating with Gemini AI on the server:", err);
      aiRecommendation = `ขออภัย ระบบวิเคราะห์อัจฉริยะไม่สามารถติดต่อเซิร์ฟเวอร์ AI ได้ในขณะนี้\n\nวิเคราะห์ระบบเบื้องต้น:\n- อัตราการปฏิบัติตามของคุณลุงคือ ${complianceRate}% ซึ่งอยู่ในเกณฑ์ดีเยี่ยม!\n- มีการลืมทานยารวม ${missed} ครั้ง กรุณาสนับสนุนให้คนไข้ทานยาให้ครบถ้วนเพื่อผลลัพธ์การรักษาที่ดีที่สุด`;
    }
  } else {
    // Elegant hardcoded template with current percentages fallback if GEMINI_API_KEY is not provisioned
    aiRecommendation = `### สรุปผลวิเคราะห์พฤติกรรมการกินยา (ระบบออฟไลน์ชั่วคราว)

🎯 **บทวิเคราะห์พฤติกรรม:**
ขอแสดงความชื่นชมต่อ **${name}** ปัจจุบันมีอัตราการทานยาตรงเวลาอยู่ที่ **${complianceRate}%** ซึ่งแสดงถึงความใส่ใจเป็นอย่างมาก มีการทานยาช้ากว่ากำหนด ${late} ครั้ง และลืมทานยา ${missed} ครั้ง จากข้อมูลพบว่ายารอบค่ำ (18:00 น.) มีความเสี่ยงที่จะเป็นรอบที่ลืมบ่อยที่สุดเนื่องจากการทำกิจกรรมอื่นอยู่

💡 **คำแนะนำทางการแพทย์ & ความปลอดภัย:**
- **ยาลดความดันและเบาหวาน (Metformin & Amlodipine)** เป็นยาที่มีความสำคัญอย่างยิ่งต่อการรักษาระดับโรคเรื้อรัง การลืมทานยางวดเช้าอาจทำให้ระดับความดันแกว่งระหว่างวันได้ 
- หากผู้ป่วยลืมทานยา ให้รีบทานทันทีที่พบนอกซะจากว่าใกล้ถึงเวลารอบถัดไปแล้ว ห้ามเพิ่มขนาดยาเป็นสองเท่าเด็ดขาด

🌟 **พัฒนาการ & การปรับปรุง:**
- แนะนำให้ขยับเวลาจัดเตรียมยาในช่องอัจฉริยะ Smart Pill Box ให้พร้อมล่วงหน้าในทุกวันอาทิตย์
- สนับสนุนให้ผู้ดูแลเปิดเสียงเตือนเสริมในระบบมือถือควบคู่กับการสั่นสะเทือนของอุปกรณ์เพื่อกระตุ้นการได้ยินของผู้สูงอายุได้อย่างมีประสิทธิภาพสูงสุด`;
  }

  res.json({
    onTimeCount: onTime,
    lateCount: late,
    missedCount: missed,
    complianceRate,
    aiRecommendation
  });
});

// ---------------- VITE MIDDLEWARE SETUP ----------------

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Smart Pill Box full-stack server running on http://localhost:${PORT}`);
  });
}

startServer();
