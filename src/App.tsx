/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import {
  Pill,
  Clock,
  Plus,
  Trash2,
  Edit,
  AlertTriangle,
  Check,
  LogOut,
  Volume2,
  User as UserIcon,
  Users,
  Settings,
  Shield,
  Calendar,
  Sparkles,
  CheckCircle2,
  BellRing,
  X,
  PlusCircle,
  HelpCircle,
  Activity,
  PhoneCall,
  ActivitySquare
} from "lucide-react";
import { UserRole, User, Medication, IntakeLog, IntakeStatus, CaregiverAlert } from "./types";
import { playBeep, playSuccessBell, playMedicineAlarm, playCaregiverSiren } from "./utils/sound";
import StatsCharts from "./components/StatsCharts";
import AIPanel from "./components/AIPanel";

export default function App() {
  // 1. Session state
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [usernameInput, setUsernameInput] = useState("");
  const [selectedRole, setSelectedRole] = useState<UserRole>(UserRole.PATIENT);
  const [caregiverPhoneInput, setCaregiverPhoneInput] = useState("");
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(false);

  // 2. Core Patient Data States (Only fetched when Patient is active or caregiver manages)
  const [medications, setMedications] = useState<Medication[]>([]);
  const [logs, setLogs] = useState<IntakeLog[]>([]);
  const [todaySummary, setTodaySummary] = useState({ onTime: 0, complianceRate: 100 });

  // 3. Caregiver Monitoring States
  const [managedPatients, setManagedPatients] = useState<any[]>([]);
  const [caregiverAlerts, setCaregiverAlerts] = useState<CaregiverAlert[]>([]);
  const [activeTab, setActiveTab] = useState<"dashboard" | "meds" | "ai" | "stats">("dashboard");

  // 4. Pill Editor State
  const [editingMed, setEditingMed] = useState<Medication | null>(null);
  const [isMedModalOpen, setIsMedModalOpen] = useState(false);
  const [medForm, setMedForm] = useState({
    name: "",
    times: ["08:00"],
    quantity: 1,
    unit: "เม็ด",
    description: "",
    remainingQuantity: 30
  });

  // 5. Active IoT Simulation / Alarm Trigger State
  const [activeAlarm, setActiveAlarm] = useState<{
    med: Medication;
    scheduledTime: string;
    countdown: number;
  } | null>(null);
  const [alarmPlaying, setAlarmPlaying] = useState(false);
  const alarmIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // 6. Local simulated device clock for preview testing
  const [simulatedClock, setSimulatedClock] = useState("08:00");
  const [simulatedClockEnabled, setSimulatedClockEnabled] = useState(false);

  // Load user from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem("smart_pillbox_user");
    if (saved) {
      try {
        const u = JSON.parse(saved);
        setCurrentUser(u);
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  // Sync data when current user changes
  useEffect(() => {
    if (currentUser) {
      fetchPrimaryData();
    } else {
      setMedications([]);
      setLogs([]);
      setManagedPatients([]);
      setCaregiverAlerts([]);
    }
  }, [currentUser]);

  // Handle live alarm beep sequence when ActiveAlarm state changes
  useEffect(() => {
    if (activeAlarm) {
      setAlarmPlaying(true);
      // Play medicine chime first
      playMedicineAlarm();
      
      // Repeat the alarm beeps every 5 seconds
      alarmIntervalRef.current = setInterval(() => {
        playMedicineAlarm();
      }, 5000);

      // Simple 60-second countdown for the elderly response window
      countdownIntervalRef.current = setInterval(() => {
        setActiveAlarm(prev => {
          if (!prev) return null;
          if (prev.countdown <= 1) {
            // Trigger timeout - patient missed the pill!
            handleMissedAlarm(prev.med, prev.scheduledTime);
            return null;
          }
          return { ...prev, countdown: prev.countdown - 1 };
        });
      }, 1000);
    } else {
      stopAlarmIntervals();
    }

    return () => stopAlarmIntervals();
  }, [activeAlarm]);

  const stopAlarmIntervals = () => {
    setAlarmPlaying(false);
    if (alarmIntervalRef.current) {
      clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  };

  // Simulated live clock tick
  useEffect(() => {
    if (!simulatedClockEnabled) return;

    const interval = setInterval(() => {
      setSimulatedClock(prev => {
        const [h, m] = prev.split(":").map(Number);
        let nm = m + 1;
        let nh = h;
        if (nm >= 60) {
          nm = 0;
          nh = (h + 1) % 24;
        }
        const newTimeStr = `${nh.toString().padStart(2, "0")}:${nm.toString().padStart(2, "0")}`;
        
        // Check if any medication is scheduled exactly for this new time
        if (currentUser && currentUser.role === UserRole.PATIENT) {
          medications.forEach(med => {
            if (med.times.includes(newTimeStr)) {
              // Trigger the IoT alarm simulation!
              triggerAlarm(med, newTimeStr);
            }
          });
        }
        
        return newTimeStr;
      });
    }, 4000); // Speed up virtual time for rich IoT testing in preview frame

    return () => clearInterval(interval);
  }, [simulatedClockEnabled, medications, currentUser]);

  const fetchPrimaryData = () => {
    if (!currentUser) return;

    if (currentUser.role === UserRole.PATIENT) {
      // Fetch patience meds
      fetch(`/api/medications/${currentUser.id}`)
        .then(res => res.json())
        .then(data => setMedications(data));

      // Fetch intake logs
      fetch(`/api/logs/${currentUser.id}`)
        .then(res => res.json())
        .then(data => {
          setLogs(data);
          calculateStats(data);
        });
    } else if (currentUser.role === UserRole.CAREGIVER) {
      // Fetch caregiving managed patients
      fetch(`/api/caregiver/patients/${currentUser.id}`)
        .then(res => res.json())
        .then(data => {
          setManagedPatients(data);
        });

      // Fetch active alerts
      fetch(`/api/caregiver/alerts`)
        .then(res => res.json())
        .then(data => setCaregiverAlerts(data));
    }
  };

  const calculateStats = (rawLogs: IntakeLog[]) => {
    const todayStr = new Date().toISOString().split("T")[0];
    const todayLogs = rawLogs.filter(l => l.date === todayStr);
    const onTime = todayLogs.filter(l => l.status === IntakeStatus.TAKEN_ON_TIME).length;
    const total = todayLogs.length;
    const rate = total > 0 ? Math.round((onTime / total) * 100) : 100;

    setTodaySummary({
      onTime,
      complianceRate: rate
    });
  };

  // Triggering visual + sound IoT box simulator ring
  const triggerAlarm = (med: Medication, time: string) => {
    // If and alarm is already ringing, ignore to avoid screen stacking
    if (activeAlarm) return;
    
    // Set active alarm state which starts Web Audio beeps
    setActiveAlarm({
      med,
      scheduledTime: time,
      countdown: 30 // 30 seconds for immediate interactive action in browser iframe
    });
  };

  // Auth logins
  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) {
      setAuthError("กรุณากรอกชื่อผู้ใช้");
      return;
    }
    setLoadingAuth(true);
    setAuthError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: usernameInput,
          role: selectedRole,
          caregiverPhone: caregiverPhoneInput,
          isRegistering: isRegisterMode
        })
      });

      const resData = await response.json();
      if (!response.ok) {
        throw new Error(resData.error || "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์");
      }

      const freshUser = resData.user;
      setCurrentUser(freshUser);
      localStorage.setItem("smart_pillbox_user", JSON.stringify(freshUser));
      playSuccessBell();
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setLoadingAuth(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("smart_pillbox_user");
    setCurrentUser(null);
    stopAlarmIntervals();
  };

  // Perform medication Intake Confirmations
  const confirmPillTaken = async (med: Medication, scheduledTime: string) => {
    if (!currentUser) return;
    const todayStr = new Date().toISOString().split("T")[0];

    try {
      const response = await fetch("/api/logs/take", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          medicationId: med.id,
          scheduledTime,
          date: todayStr,
          status: IntakeStatus.TAKEN_ON_TIME
        })
      });

      if (response.ok) {
        playSuccessBell();
        setActiveAlarm(null); // Dismiss screen/buzzer
        fetchPrimaryData(); // Refresh records
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Pill skipped or untaken in the timer window -> Escalates log on backend & updates Caretaker
  const handleMissedAlarm = async (med: Medication, scheduledTime: string) => {
    if (!currentUser) return;
    const todayStr = new Date().toISOString().split("T")[0];

    try {
      const response = await fetch("/api/logs/miss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          medicationId: med.id,
          scheduledTime,
          date: todayStr
        })
      });

      if (response.ok) {
        playCaregiverSiren(); // Sound emergency siren
        setActiveAlarm(null);
        fetchPrimaryData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Medications CRUD Form Actions
  const handleOpenMedModal = (med: Medication | null) => {
    setEditingMed(med);
    if (med) {
      setMedForm({
        name: med.name,
        times: [...med.times],
        quantity: med.quantity,
        unit: med.unit,
        description: med.description,
        remainingQuantity: med.remainingQuantity
      });
    } else {
      setMedForm({
        name: "",
        times: ["08:00"],
        quantity: 1,
        unit: "เม็ด",
        description: "",
        remainingQuantity: 30
      });
    }
    setIsMedModalOpen(true);
  };

  const handleSaveMed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !medForm.name.trim()) return;

    const url = editingMed ? `/api/medications/${editingMed.id}` : "/api/medications";
    const method = editingMed ? "PUT" : "POST";

    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          ...medForm
        })
      });

      if (response.ok) {
        setIsMedModalOpen(false);
        playSuccessBell();
        fetchPrimaryData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteMed = async (medId: string) => {
    if (!confirm("คุณต้องการลบข้อมูลยานี้ใช่หรือไม่?")) return;

    try {
      const response = await fetch(`/api/medications/${medId}`, {
        method: "DELETE"
      });

      if (response.ok) {
        playBeep(440, 0.2); // Low buzzer feedback
        fetchPrimaryData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Caregiver Resolving Alert
  const resolveCaretakerAlert = async (alertId: string) => {
    try {
      const response = await fetch("/api/caregiver/resolve-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertId })
      });

      if (response.ok) {
        playSuccessBell();
        fetchPrimaryData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Form helpers
  const handleTimeChange = (index: number, val: string) => {
    const updatedTimes = [...medForm.times];
    updatedTimes[index] = val;
    setMedForm({ ...medForm, times: updatedTimes });
  };

  const addTimeSlot = () => {
    setMedForm({ ...medForm, times: [...medForm.times, "12:00"] });
  };

  const removeTimeSlot = (index: number) => {
    if (medForm.times.length === 1) return;
    const updatedTimes = medForm.times.filter((_, i) => i !== index);
    setMedForm({ ...medForm, times: updatedTimes });
  };

  // Today's timeline scheduler status
  const getTodaySlotStatus = (med: Medication, scheduledTime: string) => {
    const todayStr = new Date().toISOString().split("T")[0];
    const logId = `log-${med.id}-${todayStr}-${scheduledTime.replace(":", "")}`;
    const matched = logs.find(l => l.id === logId);
    return matched ? matched.status : IntakeStatus.PENDING;
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans antialiased text-gray-900 pb-16">
      {/* 1. Header Navigation and App Banner */}
      <header className="bg-gradient-to-r from-blue-700 to-blue-600 text-white shadow-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-white text-blue-700 p-2 rounded-2xl shadow-sm">
              <Pill className="w-8 h-8 animate-bounce" />
            </div>
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight">Smart Pill Box</h1>
              <p className="text-sm text-blue-100 font-medium">ระบบกล่องยาอัจฉริยะสำหรับผู้สูงอายุและผู้ดูแล</p>
            </div>
          </div>

          {currentUser ? (
            <div className="flex items-center gap-4 flex-wrap justify-center">
              <div className="bg-blue-800/60 px-4 py-2 rounded-2xl border border-blue-500/30 flex items-center gap-2">
                <UserIcon className="w-5 h-5 text-emerald-300" />
                <span className="text-base font-bold">
                  {currentUser.role === UserRole.PATIENT ? "👴 ผู้ได้รับประทานยา: " : "👩‍⚕️ ผู้ดูแล: "}
                  {currentUser.patientName || currentUser.username}
                </span>
              </div>

              <button
                id="btn-logout"
                onClick={handleLogout}
                className="bg-red-500 hover:bg-red-600 text-white font-bold px-4 py-2 rounded-xl transition flex items-center gap-2 shadow-sm text-base"
              >
                <LogOut className="w-5 h-5" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          ) : (
            <div className="text-blue-100 text-sm font-semibold flex items-center gap-1.5">
              <Shield className="w-4 h-4" />
              <span>โหมดรักษาความปลอดภัยระดับครอบครัว</span>
            </div>
          )}
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 mt-6 sm:px-6 lg:px-8">
        
        {/* LOBBY / LOGIN GATES */}
        {!currentUser ? (
          <div className="max-w-md mx-auto bg-white border-2 border-slate-100 rounded-3xl p-8 shadow-xl mt-12">
            <div className="text-center mb-6">
              <h2 className="text-3xl font-black text-blue-900">
                {isRegisterMode ? "สมัครสมาชิกใหม่" : "เข้าสู่ระบบครอบครัว"}
              </h2>
              <p className="text-gray-500 text-lg mt-1">
                กรุณาเข้าใช้งานเพื่อติดตามและเตือนเวลาทานยาอัจฉริยะ
              </p>
            </div>

            <form onSubmit={handleAuth} className="space-y-6">
              {authError && (
                <div className="bg-rose-50 text-rose-800 border border-rose-100 rounded-xl p-3 text-base text-center">
                  {authError}
                </div>
              )}

              {/* Username Input */}
              <div>
                <label className="block text-gray-700 text-lg font-bold mb-2">
                  ชื่อผู้ใช้งานผู้รับประทานยา (หรือชื่อคนดูแล)
                </label>
                <input
                  id="auth-username"
                  type="text"
                  placeholder="เช่น คุณตาประสิทธิ์, คุณนิ่ม"
                  value={usernameInput}
                  onChange={e => setUsernameInput(e.target.value)}
                  className="w-full text-lg border-2 border-slate-200 rounded-2xl px-4 py-3.5 focus:border-blue-500 focus:outline-none"
                  required
                />
              </div>

              {/* Role Selection */}
              <div>
                <label className="block text-gray-700 text-lg font-bold mb-2">บทบาทผู้ใช้งาน</label>
                <div className="grid grid-cols-2 gap-4">
                  <button
                    id="role-patient"
                    type="button"
                    onClick={() => setSelectedRole(UserRole.PATIENT)}
                    className={`flex flex-col items-center justify-center p-4 border-3 rounded-2xl ${
                      selectedRole === UserRole.PATIENT
                        ? "border-blue-600 bg-blue-50/50 text-blue-900"
                        : "border-slate-200 hover:border-slate-300 text-gray-600"
                    }`}
                  >
                    <UserIcon className="w-10 h-10 mb-2" />
                    <span className="font-bold text-lg">👴 ผู้สูงอายุ / ผู้ป่วย</span>
                  </button>

                  <button
                    id="role-caregiver"
                    type="button"
                    onClick={() => setSelectedRole(UserRole.CAREGIVER)}
                    className={`flex flex-col items-center justify-center p-4 border-3 rounded-2xl ${
                      selectedRole === UserRole.CAREGIVER
                        ? "border-blue-600 bg-blue-50/50 text-blue-900"
                        : "border-slate-200 hover:border-slate-300 text-gray-600"
                    }`}
                  >
                    <Users className="w-10 h-10 mb-2" />
                    <span className="font-bold text-lg">👩‍⚕️ ผู้ดูแล (Caregiver)</span>
                  </button>
                </div>
              </div>

              {/* Patient Caregiver Phone integration for SMS simulator alerts */}
              {selectedRole === UserRole.PATIENT && isRegisterMode && (
                <div>
                  <label className="block text-gray-700 text-lg font-bold mb-2">
                    เบอร์มือถือผู้ดูแล (เพื่อรับแจ้งภัยฉุกเฉินสวมรอย)
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    placeholder="เช่น 0891234567"
                    value={caregiverPhoneInput}
                    onChange={e => setCaregiverPhoneInput(e.target.value)}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-2 focus:border-blue-500 focus:outline-none"
                  />
                  <p className="text-gray-400 text-sm mt-1">
                    ระบบจะส่งหน้าจอเตือนหาเพจผู้ดูแลเมื่อผู้สูงอายุไม่ได้กินยาภายในกำหนดเวลา
                  </p>
                </div>
              )}

              <button
                id="auth-submit-btn"
                type="submit"
                disabled={loadingAuth}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-bold py-4 rounded-2xl text-xl mt-3 transition shadow-md"
              >
                {loadingAuth ? "กำลังประมวลผล..." : isRegisterMode ? "ลงทะเบียนสำเร็จ" : "เข้าสู่แดชบอร์ด"}
              </button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setIsRegisterMode(!isRegisterMode)}
                  className="text-blue-600 hover:underline font-bold text-lg"
                >
                  {isRegisterMode ? "เปลี่ยนเป็นเข้าสู่ระบบด้วยชื่อที่มีอยู่แล้ว" : "ยังไม่มีชื่อผู้ใช้? คลิกสมัครสมาชิกที่นี่"}
                </button>
              </div>
            </form>

            {/* Quick Demo Assist Block */}
            <div className="bg-blue-50 border border-blue-200 p-4 rounded-2xl mt-8 text-sm">
              <span className="font-bold text-blue-900 block mb-1">💡 ทดสอบด่วนเพื่อตรวจสอบความสามารถ:</span>
              <p className="text-gray-700 mb-2">ไม่ต้องกรอกก็ได้! ทางเราเตรียมข้อมูลคุณตาสมมุติพร้อมระบบแจ้งเตือนสุดล้ำไว้ให้แล้ว:</p>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setUsernameInput("คุณตา ประสิทธิ์");
                    setSelectedRole(UserRole.PATIENT);
                  }}
                  className="bg-blue-100 hover:bg-blue-200 text-blue-900 px-3 py-1.5 rounded-lg font-bold"
                >
                  คุณตาประสิทธิ์ (ผู้ป่วย)
                </button>
                <button
                  onClick={() => {
                    setUsernameInput("คุณนิ่ม");
                    setSelectedRole(UserRole.CAREGIVER);
                  }}
                  className="bg-blue-100 hover:bg-blue-200 text-blue-900 px-3 py-1.5 rounded-lg font-bold"
                >
                  คุณนิ่ม (ผู้ดูแล)
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* LOGGED IN VIEWS CONTAINER */
          <div className="space-y-6">

            {/* IOT PILL BOX SIMULATION BAR */}
            <div className="bg-emerald-600 text-white rounded-3xl p-5 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="bg-white/20 p-2.5 rounded-2xl">
                  <BellRing className="w-8 h-8 animate-pulse text-yellow-300" />
                </div>
                <div>
                  <h3 className="text-xl font-bold">ชุดตัวจำลอง IoT (Smart Pill Box Simulator Grid)</h3>
                  <p className="text-sm text-emerald-100">
                    จำลองแผงกดปุ่มเวลาเพื่อทดสอบการตอบรับสัญญาณ แจ้งเตือน และเสียงไซเรนส่งหาผู้ดูแล
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <div className="bg-emerald-800 px-4 py-2.5 rounded-2xl flex items-center gap-2">
                  <span className="text-sm font-semibold text-emerald-200">เวลาจำลอง:</span>
                  <input
                    type="text"
                    value={simulatedClock}
                    onChange={e => setSimulatedClock(e.target.value)}
                    className="w-16 text-center font-bold text-lg bg-emerald-700 text-white rounded-xl py-0.5 border-none focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      setSimulatedClockEnabled(!simulatedClockEnabled);
                      playBeep(650, 0.1);
                    }}
                    className={`text-sm font-bold px-3 py-1 rounded-xl transition ${
                      simulatedClockEnabled ? "bg-red-500 hover:bg-red-600" : "bg-blue-500 hover:bg-blue-600"
                    }`}
                  >
                    {simulatedClockEnabled ? "หยุดนาฬิกา" : "เริ่มเดินนาฬิกาเร่งเวลา"}
                  </button>
                </div>

                <div className="text-xs bg-emerald-500/30 px-3 py-2 rounded-xl text-emerald-100 italic">
                  *เร่งเวลาทุก ๆ 4 วินาที/นาที เพื่อทดสอบตารางยา
                </div>
              </div>
            </div>

            {/* NAVIGATION TABS FOR ROLES */}
            <div className="flex border-b-2 border-slate-200 gap-2">
              <button
                onClick={() => setActiveTab("dashboard")}
                className={`font-black text-xl pb-4.5 px-4 tracking-tight border-b-3 transition duration-150 ${
                  activeTab === "dashboard"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                📅 แดชบอร์ดเป้าหมายวันนี้
              </button>
              <button
                onClick={() => setActiveTab("meds")}
                className={`font-black text-xl pb-4.5 px-4 tracking-tight border-b-3 transition duration-150 ${
                  activeTab === "meds"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                💊 รายการยาทั้งหมด
              </button>
              <button
                onClick={() => setActiveTab("stats")}
                className={`font-black text-xl pb-4.5 px-4 tracking-tight border-b-3 transition duration-150 ${
                  activeTab === "stats"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                📊 กราฟและสถิติ
              </button>
              <button
                onClick={() => setActiveTab("ai")}
                className={`font-black text-xl pb-4.5 px-4 tracking-tight border-b-3 transition duration-150 ${
                  activeTab === "ai"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                🧠 วิเคราะห์ AI รายงาน
              </button>
            </div>

            {/* TAB CONTENT 1: TODAY'S MEDS DASHBOARD */}
            {activeTab === "dashboard" && (
              <div className="space-y-6">
                {currentUser.role === UserRole.CAREGIVER ? (
                  /* CAREGIVER MAIN INTERFACE */
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Left & Middle Column (Patients profiles) */}
                    <div className="lg:col-span-2 space-y-6">
                      <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-sm">
                        <div className="flex justify-between items-center mb-6">
                          <div>
                            <h2 className="text-2xl font-bold text-gray-800">คนไข้ของคุณในการคุ้มครอง</h2>
                            <p className="text-gray-500 text-base">ระบบกล้องยาติดตามผู้สูงอายุส่งสตรีมข้อมูลเรียลไทม์</p>
                          </div>
                          <span className="bg-emerald-100 text-emerald-800 px-3.5 py-1.5 rounded-full font-bold text-base">
                            เชื่อมตู้ส่งยา 1 เครื่อง
                          </span>
                        </div>

                        {managedPatients.length === 0 ? (
                          <div className="py-12 text-center text-gray-400">
                            ยังไม่มีข้อมูลคนไข้ที่ระบุ
                          </div>
                        ) : (
                          managedPatients.map(pat => {
                            const totalPatMeds = pat.medications?.length || 0;
                            const patLogs = pat.logs || [];
                            const rate = patLogs.length > 0 
                              ? Math.round((patLogs.filter((l: any) => l.status === IntakeStatus.TAKEN_ON_TIME).length / patLogs.length) * 100) 
                              : 100;

                            return (
                              <div key={pat.id} className="border-3 border-blue-50/70 rounded-2xl p-6 hover:bg-slate-50/50 transition duration-150 mb-4">
                                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
                                  <div className="flex items-center gap-3">
                                    <div className="bg-blue-100 text-blue-800 w-12 h-12 rounded-full flex items-center justify-center font-bold text-xl">
                                      👴
                                    </div>
                                    <div>
                                      <h3 className="text-xl font-bold text-gray-800">{pat.name}</h3>
                                      <p className="text-gray-500 text-md flex items-center gap-1">
                                        <PhoneCall className="w-4 h-4" />
                                        <span>สายต่อตรงเหตุฉุกเฉินผู้ดูแล: {pat.caregiverPhone || "ไม่ได้ลงทะเบียนเบอร์"}</span>
                                      </p>
                                    </div>
                                  </div>

                                  <div className="text-right">
                                    <div className="text-2xl font-black text-emerald-600">{rate}%</div>
                                    <div className="text-sm text-gray-500 font-semibold">อัตราตรงเวลาโดยรวม</div>
                                  </div>
                                </div>

                                {/* Patient medication timelines */}
                                <div className="mt-4">
                                  <h4 className="text-lg font-bold text-gray-700 mb-3">เป้าหมายยาประจำวันของคุณตา</h4>
                                  <div className="space-y-3">
                                    {pat.medications?.map((m: Medication) => (
                                      <div key={m.id} className="bg-white p-3 rounded-xl border border-slate-100 flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-3">
                                          <Pill className="text-blue-500 w-5 h-5" />
                                          <div>
                                            <span className="font-bold text-md text-gray-800">{m.name}</span>
                                            <span className="text-gray-400 text-sm ml-2">({m.quantity} {m.unit})</span>
                                          </div>
                                        </div>

                                        <div className="flex gap-2">
                                          {m.times.map(t => {
                                            const status = getTodaySlotStatus(m, t);
                                            return (
                                              <span
                                                key={t}
                                                className={`px-3 py-1.5 rounded-xl text-sm font-bold flex items-center gap-1 ${
                                                  status === IntakeStatus.TAKEN_ON_TIME
                                                    ? "bg-emerald-100 text-emerald-800"
                                                    : status === IntakeStatus.TAKEN_LATE
                                                    ? "bg-yellow-100 text-yellow-850"
                                                    : status === IntakeStatus.MISSED
                                                    ? "bg-rose-100 text-rose-800"
                                                    : "bg-gray-100 text-gray-600"
                                                }`}
                                              >
                                                <Clock className="w-4 h-4" />
                                                <span>{t}น.</span>
                                                <span className="text-xs">
                                                  ({status === IntakeStatus.TAKEN_ON_TIME ? "กินตรงเวลา" : status === IntakeStatus.TAKEN_LATE ? "กินช้า" : status === IntakeStatus.MISSED ? "ลืมทาน!" : "รอเวลา"})
                                                </span>
                                              </span>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Right Column (Emergency Caregiver Alerts Log) */}
                    <div className="space-y-6">
                      <div className="bg-white border-2 border-slate-100 rounded-3xl p-6 shadow-sm">
                        <div className="border-b pb-4 mb-4 flex justify-between items-center">
                          <div>
                            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                              <AlertTriangle className="w-6 h-6 text-red-500 animate-pulse" />
                              <span>ประวัติสัญญาณเตือนฉุกเฉิน</span>
                            </h2>
                            <p className="text-gray-500 text-sm">ผู้ป่วยลืมทานยาหรือกดข้ามกล่องปลุกเตือน</p>
                          </div>
                        </div>

                        <div className="space-y-4">
                          {caregiverAlerts.filter(a => !a.resolved).length === 0 ? (
                            <div className="py-8 text-center text-gray-400 text-md bg-slate-50 rounded-2xl border">
                              🟢 ปลอดภัย ยอดเยี่ยม! ไม่มีสัญญาณตกค้างในระบบในขณะนี้
                            </div>
                          ) : (
                            caregiverAlerts.filter(a => !a.resolved).map(al => (
                              <div key={al.id} className="bg-red-50/70 border-3 border-red-200 p-4 rounded-2xl space-y-3 relative overflow-hidden">
                                <span className="absolute top-0 right-0 bg-red-600 text-white text-xs font-black px-2 py-0.5 rounded-bl">
                                  MISSED ALARM
                                </span>

                                <div className="text-md font-extrabold text-red-950 flex items-center gap-1.5">
                                  <span>🚨 เกิดข้อผิดพลาดกับคุณตา ประสิทธิ์</span>
                                </div>
                                <p className="text-sm text-red-900 leading-relaxed">
                                  ผู้ป่วยลืมทานยา: <strong>{al.medicationName}</strong><br />
                                  รอบเวลาที่นัดไว้: <strong>{al.scheduledTime}น.</strong><br />
                                  เวลาล่วงเลย: <span className="text-red-700 font-bold">{al.timeMissed}</span>
                                </p>

                                <button
                                  id={`btn-resolve-alert-${al.id}`}
                                  onClick={() => resolveCaretakerAlert(al.id)}
                                  className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-2 rounded-xl transition text-base flex items-center justify-center gap-1.5 shadow"
                                >
                                  <Check className="w-5 h-5" />
                                  <span>รับทราบ/โทรติตด่อเรียบร้อยแล้ว</span>
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {/* Resolved alerts scroll */}
                      <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-sm">
                        <h3 className="text-md font-bold text-gray-500 mb-2 uppercase tracking-wider">ประวัติแก้ไขแล้วในวันนี้</h3>
                        <div className="space-y-2 max-h-40 overflow-y-auto">
                          {caregiverAlerts.filter(a => a.resolved).length === 0 ? (
                            <div className="text-sm text-gray-400">ไม่มีรายการใดๆ</div>
                          ) : (
                            caregiverAlerts.filter(a => a.resolved).map(al => (
                              <div key={al.id} className="bg-slate-50 border border-slate-100 p-3 rounded-xl flex justify-between items-center text-sm">
                                <div>
                                  <span className="font-semibold text-gray-800">{al.medicationName}</span>
                                  <span className="text-xs block text-gray-400">แก้ไขเรียบร้อยในคลังข้อมูล</span>
                                </div>
                                <span className="text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold rounded-lg">
                                  Resolved
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* PATIENT MAIN INTERFACE */
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Left & Center Column (Active medications today timeline display) */}
                    <div className="lg:col-span-2 space-y-6">
                      <div className="bg-white border-2 border-slate-100 rounded-3xl p-6 shadow-sm">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
                          <div>
                            <h2 className="text-2xl font-black text-slate-800">เป้าหมายยาประจำวันของคุณตา</h2>
                            <p className="text-gray-500 text-md">เช็กตารางยาตรงเวลาเพื่อรักษาประสิทธิภาพการรักษา</p>
                          </div>

                          <div className="bg-blue-50 border border-blue-100 p-4 rounded-2xl flex items-center gap-3">
                            <Clock className="w-8 h-8 text-blue-600 animate-spin" />
                            <div>
                              <span className="text-sm font-semibold text-blue-800 block">เวลาจำลองอุปกรณ์:</span>
                              <span className="text-2xl font-black text-blue-900 tracking-wider">
                                {simulatedClock} น.
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* List of today medications timeline */}
                        {medications.length === 0 ? (
                          <div id="no-meds-alert" className="py-16 text-center text-gray-500 flex flex-col items-center justify-center gap-3 bg-slate-50 rounded-2xl border border-dashed">
                            <Pill className="w-16 h-16 text-gray-300 animate-pulse" />
                            <div>
                              <p className="text-xl font-bold">ไม่มีข้อมูลยาสำหรับคุณตา</p>
                              <p className="text-base text-gray-400">กรุณาเพิ่มรายการยาไปสลอตต่าง ๆ เพื่อเริ่มแอปพลิเคชัน</p>
                              <button
                                onClick={() => setActiveTab("meds")}
                                className="mt-4 bg-blue-600 text-white font-bold px-4 py-2 rounded-xl text-base"
                              >
                                เพิ่มชื่อยาที่นี่เลย
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {medications.flatMap(med =>
                              med.times.map(time => {
                                const status = getTodaySlotStatus(med, time);
                                return (
                                  <div
                                    key={`${med.id}-${time}`}
                                    className={`p-4 sm:p-5 rounded-2xl border-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all duration-150 ${
                                      status === IntakeStatus.TAKEN_ON_TIME
                                        ? "bg-emerald-50/50 border-emerald-200"
                                        : status === IntakeStatus.TAKEN_LATE
                                        ? "bg-yellow-50/55 border-yellow-200"
                                        : status === IntakeStatus.MISSED
                                        ? "bg-rose-50/50 border-rose-200 opacity-80"
                                        : "bg-white border-slate-100 hover:border-slate-200"
                                    }`}
                                  >
                                    <div className="flex items-start gap-4">
                                      <div className={`p-3.5 rounded-2xl ${
                                        status === IntakeStatus.TAKEN_ON_TIME
                                          ? "bg-emerald-100 text-emerald-800"
                                          : status === IntakeStatus.MISSED
                                          ? "bg-rose-100 text-rose-800"
                                          : "bg-blue-100 text-blue-800"
                                      }`}>
                                        <Clock className="w-8 h-8" />
                                        <div className="text-center font-black mt-1 text-md">{time}</div>
                                      </div>

                                      <div className="space-y-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <h3 className="text-2xl font-bold text-gray-800">{med.name}</h3>
                                          <span className="bg-slate-100 text-slate-800 px-2.5 py-0.5 rounded-lg text-md font-bold">
                                            {med.quantity} {med.unit}
                                          </span>
                                        </div>
                                        <p className="text-gray-500 text-lg leading-relaxed">{med.description}</p>
                                        <div className="flex items-center gap-1.5 text-md">
                                          <span className="font-semibold text-gray-400">เหลือในตู้ยา:</span>
                                          <span className={`font-extrabold ${med.remainingQuantity <= 5 ? "text-rose-600 animate-pulse" : "text-gray-500"}`}>
                                            {med.remainingQuantity} {med.unit}
                                          </span>
                                          {med.remainingQuantity <= 5 && <span className="text-xs text-rose-600 font-bold">(ยาใกล้หมด!)</span>}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Confirm state trigger button / status indicator */}
                                    <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                                      {status === IntakeStatus.PENDING ? (
                                        <div className="flex gap-2 w-full sm:w-auto">
                                          {/* Simulate Pill Box Ring Action for quick testing */}
                                          <button
                                            id={`btn-simulate-ring-${med.id}`}
                                            onClick={() => triggerAlarm(med, time)}
                                            className="flex-1 sm:flex-none border-2 border-dashed border-emerald-500 hover:bg-emerald-50 text-emerald-700 font-bold px-4 py-3 rounded-2xl text-base transition flex items-center justify-center gap-1"
                                          >
                                            <Volume2 className="w-5 h-5 animate-pulse" />
                                            <span>ทดลองเสียงสัญญาณ</span>
                                          </button>
                                          
                                          <button
                                            id={`btn-confirm-taken-${med.id}`}
                                            onClick={() => confirmPillTaken(med, time)}
                                            className="flex-1 sm:flex-none bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3 rounded-2xl text-lg transition shadow flex items-center justify-center gap-1"
                                          >
                                            <Check className="w-6 h-6" />
                                            <span>ฉันทานแล้ว</span>
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-2">
                                          <span className={`px-4 py-2 rounded-2xl text-lg font-black flex items-center gap-1.5 ${
                                            status === IntakeStatus.TAKEN_ON_TIME
                                              ? "bg-emerald-500 text-white"
                                              : status === IntakeStatus.TAKEN_LATE
                                              ? "bg-yellow-500 text-white"
                                              : "bg-rose-500 text-white"
                                          }`}>
                                            {status === IntakeStatus.TAKEN_ON_TIME ? (
                                              <>
                                                <CheckCircle2 className="w-5 h-5" />
                                                <span>กินแล้ว (ตรงเวลา)</span>
                                              </>
                                            ) : status === IntakeStatus.TAKEN_LATE ? (
                                              <>
                                                <Clock className="w-5 h-5" />
                                                <span>กินช้ากว่ากำหนด</span>
                                              </>
                                            ) : (
                                              <>
                                                <AlertTriangle className="w-5 h-5" />
                                                <span>ลืมกินยานี้</span>
                                              </>
                                            )}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right Column (Compliance Status widgets) */}
                    <div className="space-y-6">
                      <div className="p-6 bg-gradient-to-br from-blue-600 to-blue-500 text-white rounded-3xl shadow-sm space-y-4">
                        <div className="flex items-center gap-3 border-b border-white/20 pb-4">
                          <Pill className="w-8 h-8" />
                          <div>
                            <h3 className="text-xl font-bold">บันทึกพฤติกรรมวันนี้</h3>
                            <p className="text-sm text-blue-100">สรุปความสำเร็จในการรับประทานยารายวัน</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 text-center">
                          <div className="bg-white/10 p-3 rounded-2xl">
                            <span className="block text-4xl font-extrabold">{todaySummary.onTime}</span>
                            <span className="text-xs text-blue-100 font-semibold uppercase">ตรงตามเวลา</span>
                          </div>
                          <div className="bg-white/10 p-3 rounded-2xl">
                            <span className="block text-4xl font-extrabold">{todaySummary.complianceRate}%</span>
                            <span className="text-xs text-blue-100 font-semibold uppercase">ดัชนีวินัยวันนี้</span>
                          </div>
                        </div>

                        <div className="pt-2">
                          <div className="w-full bg-blue-800 rounded-full h-3 overflow-hidden">
                            <div
                              className="bg-emerald-400 h-full rounded-full transition-all duration-300"
                              style={{ width: `${todaySummary.complianceRate}%` }}
                            ></div>
                          </div>
                          <span className="text-xs block text-right mt-1.5 text-blue-100 font-semibold">
                            เป้าหมายสากลคืออย่างน้อย 85%
                          </span>
                        </div>
                      </div>

                      {/* Guide info card */}
                      <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-sm space-y-4">
                        <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                          <HelpCircle className="w-5 h-5 text-blue-500" />
                          <span>คู่มือสำหรับผู้สูงอายุ</span>
                        </h3>
                        <p className="text-gray-600 leading-relaxed text-sm">
                          1. เมื่อถึงเวลากินยา กล่อง Smart Pill Box จะมีเสียงบี๊บดังสั่นสะเทือนเตือนพร้อมสัญญาณไฟสีเขียวสว่างวาบ<br /><br />
                          2. ให้กดยืนยันปุ่มขนาดใหญ่ที่ตัวเครื่องทันทีที่หยิบยากิน<br /><br />
                          3. <span className="font-bold text-rose-600">ข้อควรระวัง:</span> หากไม่กินยาภายใน 15 นาที ระบบจะส่งข้อความแจ้งเตือนสีแดงหาผู้ดูแลทันทีโดยอัตโนมัติ เพื่อเข้าช่วยเหลือ
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 2: DETAILS OF ALL MEDICATIONS & CRUD */}
            {activeTab === "meds" && (
              <div id="meds-tab" className="bg-white border-2 border-slate-100 rounded-3xl p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 border-b pb-5">
                  <div>
                    <h2 className="text-2xl font-black text-gray-800">ตู้จัดการยาประจำตัว</h2>
                    <p className="text-gray-500 text-lg">เพิ่ม ลบ หรือแก้ไขประวัติและขนาดยาของผู้สูงอายุ</p>
                  </div>

                  <button
                    id="btn-add-med"
                    onClick={() => handleOpenMedModal(null)}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-black px-6 py-4 rounded-2xl transition shadow flex items-center justify-center gap-2 text-xl"
                  >
                    <Plus className="w-6 h-6" />
                    <span>เพิ่มยากล่องใหม่</span>
                  </button>
                </div>

                {medications.length === 0 ? (
                  <div className="py-20 text-center text-gray-400">
                    <p className="text-xl font-bold">ยังไม่มีรายชื่อยาในฐานข้อมูล</p>
                    <p className="text-md mt-1">กรุณากดที่ปุ่มเพิ่มยาด้านบนเพื่อกรอกรายการแรก</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {medications.map(med => (
                      <div key={med.id} className="border-2 border-slate-100 rounded-2xl p-5 hover:border-blue-200 transition duration-150 relative bg-slate-50/30">
                        <div className="absolute top-4 right-4 flex gap-1.5">
                          <button
                            id={`btn-edit-med-${med.id}`}
                            onClick={() => handleOpenMedModal(med)}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-800 p-2.5 rounded-xl transition"
                            title="แก้ไขยา"
                          >
                            <Edit className="w-5 h-5" />
                          </button>
                          <button
                            id={`btn-delete-med-${med.id}`}
                            onClick={() => handleDeleteMed(med.id)}
                            className="bg-rose-100 hover:bg-rose-200 text-rose-600 p-2.5 rounded-xl transition"
                            title="ลบยา"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>

                        <div className="space-y-4">
                          <div className="flex items-center gap-2.5">
                            <span className="p-3 bg-blue-150 text-blue-800 rounded-2xl font-bold block text-2xl">
                              💊
                            </span>
                            <div>
                              <h3 className="text-xl font-bold text-gray-900 pr-16">{med.name}</h3>
                              <span className="text-xs font-semibold text-gray-400">ID: {med.id}</span>
                            </div>
                          </div>

                          <div className="border-t border-slate-100 pt-3 space-y-2">
                            <div className="text-md flex items-center gap-2 text-gray-650">
                              <Clock className="w-5 h-5 text-blue-500" />
                              <span className="font-semibold text-gray-650">ตารางส่งสัญญาณเตือน:</span>
                              <div className="flex flex-wrap gap-1">
                                {med.times.map(t => (
                                  <span key={t} className="bg-blue-100 text-blue-800 font-bold px-2.5 py-0.5 rounded-xl text-md">
                                    {t}น.
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="text-md flex items-center gap-2">
                              <span className="font-semibold text-gray-400">ปริมาณทานยา:</span>
                              <span className="font-extrabold text-blue-900">{med.quantity} {med.unit}</span>
                            </div>

                            <div className="text-md flex items-center gap-2">
                              <span className="font-semibold text-gray-400">จำนวนคงเหลือในกล่อง Smart:</span>
                              <span className={`font-black ${med.remainingQuantity <= 5 ? "text-rose-600 animate-pulse" : "text-gray-800"}`}>
                                {med.remainingQuantity} {med.unit}
                              </span>
                            </div>

                            {med.description && (
                              <div className="bg-white p-3 rounded-xl border border-slate-100 text-md text-gray-600 pr-2">
                                <span className="font-bold text-gray-650 block mb-0.5">⚠️ คำอภิบาลวิธีกินยา:</span>
                                {med.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 3: STATS CHARTS DATA VISUALIZATIONS */}
            {activeTab === "stats" && (
              <div id="stats-tab">
                <StatsCharts logs={logs} />
              </div>
            )}

            {/* TAB CONTENT 4: AI SUMMARY ANALYTICS */}
            {activeTab === "ai" && (
              <div id="ai-tab">
                <AIPanel
                  userId={currentUser.role === UserRole.PATIENT ? currentUser.id : "patient-grandpa"}
                  onRefreshStats={fetchPrimaryData}
                  onTimeCount={logs.filter(l => l.status === IntakeStatus.TAKEN_ON_TIME).length}
                  lateCount={logs.filter(l => l.status === IntakeStatus.TAKEN_LATE).length}
                  missedCount={logs.filter(l => l.status === IntakeStatus.MISSED).length}
                  complianceRate={
                    logs.length > 0
                      ? Math.round((logs.filter(l => l.status === IntakeStatus.TAKEN_ON_TIME).length / logs.length) * 100)
                      : 100
                  }
                />
              </div>
            )}

          </div>
        )}

      </main>

      {/* 2. Visual IoT Alarm Alert Overlays Popup Alert when scheduled time triggers */}
      {activeAlarm && (
        <div id="visual-alarm-overlay" className="fixed inset-0 bg-slate-900/80 flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl border-3 border-rose-500 p-8 max-w-lg w-full text-center space-y-6 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 bg-rose-600 text-white font-bold py-2 text-md flex items-center justify-center gap-1.5 animate-pulse">
              <span className="w-2.5 h-2.5 bg-white rounded-full animate-ping"></span>
              <span>กล่องยาอัจฉริยะกำลังดังเตือนคู่เสียงสั่น (IoT Alert Box Active)</span>
            </div>

            <div className="pt-6 flex justify-center mb-2">
              <div className="bg-rose-100 text-rose-600 p-5 rounded-full inline-block animate-bounce">
                <BellRing className="w-16 h-16" />
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-gray-45.5 font-bold uppercase tracking-widest text-md block">รอบเวลาจัดยาเสร็จ {activeAlarm.scheduledTime}น.</span>
              <h2 className="text-3xl font-black text-rose-700">{activeAlarm.med.name}</h2>
              <div className="inline-block bg-sky-100 text-sky-900 text-xl font-bold px-4 py-2 rounded-2xl">
                ขนาดยาที่ต้องรับประทาน: {activeAlarm.med.quantity} {activeAlarm.med.unit}
              </div>
            </div>

            {activeAlarm.med.description && (
              <p className="bg-rose-50 border border-rose-100 text-rose-950 p-4 rounded-2xl text-lg font-bold">
                💡 ข้อบ่งชี้เฉพาะ: {activeAlarm.med.description}
              </p>
            )}

            {/* Countdown bar warning representation */}
            <div className="space-y-2 pb-2">
              <div className="flex justify-between items-center text-sm font-bold text-gray-500">
                <span>กรุณากดรับสติ๊กเกอร์ก่อนแจ้งเตือนผู้ดูแล...</span>
                <span className="text-rose-600 text-lg">เหลือเวลา {activeAlarm.countdown} วินาที</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-4 overflow-hidden">
                <div
                  className="bg-rose-650 h-full transition-all duration-1000"
                  style={{ width: `${(activeAlarm.countdown / 30) * 100}%` }}
                ></div>
              </div>
            </div>

            {/* Overlay interactive buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                id="btn-dismiss-miss-alarm"
                onClick={() => handleMissedAlarm(activeAlarm.med, activeAlarm.scheduledTime)}
                className="bg-slate-150 hover:bg-slate-200 text-slate-800 font-bold py-4 rounded-2xl text-lg transition"
              >
                ละทิ้งรอบนี้ / ส่งฉุกเฉินหาญาติ
              </button>

              <button
                id="btn-confirm-taken-alarm"
                onClick={() => confirmPillTaken(activeAlarm.med, activeAlarm.scheduledTime)}
                className="bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold py-4 rounded-2xl text-xl transition flex items-center justify-center gap-2 shadow"
              >
                <Check className="w-6 h-6" />
                <span>ฉันกินยาเสร็จแล้ว (Confirm)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. CRUD ADD/EDIT MEDICATION MODAL */}
      {isMedModalOpen && (
        <div id="medication-form-modal" className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl relative overflow-y-auto max-h-[90vh]">
            <button
              id="btn-close-med-modal"
              onClick={() => setIsMedModalOpen(false)}
              className="absolute top-4 right-4 bg-slate-100 hover:bg-slate-200 text-slate-700 p-2 rounded-full transition"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <Pill className="text-blue-600 w-8 h-8" />
              <h2 className="text-2xl font-black text-gray-800">
                {editingMed ? "แก้ไขรายละเอียดตารางยา" : "จัดการยากล่องใหม่"}
              </h2>
            </div>

            <form onSubmit={handleSaveMed} className="space-y-5">
              {/* Name */}
              <div>
                <label className="block text-gray-700 text-md font-bold mb-1.5">ชื่อเต็มของยา</label>
                <input
                  type="text"
                  placeholder="เช่น พาราเซตามอล, ยาลดความดัน"
                  value={medForm.name}
                  onChange={e => setMedForm({ ...medForm, name: e.target.value })}
                  className="w-full border-2 border-slate-200 rounded-xl px-4 py-2.5 focus:border-blue-500 focus:outline-none text-base"
                  required
                />
              </div>

              {/* Quantity and Unit */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-700 text-md font-bold mb-1.5">ขนาดยาที่ต้องทาน (โดส)</label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={medForm.quantity}
                    onChange={e => setMedForm({ ...medForm, quantity: Number(e.target.value) })}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-2.5 focus:border-blue-500 focus:outline-none text-base"
                    required
                  />
                </div>
                <div>
                  <label className="block text-gray-700 text-md font-bold mb-1.5">หน่วยลักษณะยา</label>
                  <input
                    type="text"
                    placeholder="เม็ด, แคปซูล, ซอง, ช้อนชา"
                    value={medForm.unit}
                    onChange={e => setMedForm({ ...medForm, unit: e.target.value })}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-2.5 focus:border-blue-500 focus:outline-none text-base"
                    required
                  />
                </div>
              </div>

              {/* Scheduled Times (Dynamic List) */}
              <div className="space-y-2">
                <label className="block text-gray-700 text-md font-bold">เวลาที่ต้องแจ้งเตือน (ทานวันละกี่รอบ)</label>
                {medForm.times.map((timeSlot, index) => (
                  <div key={index} className="flex gap-2 items-center">
                    <Clock className="w-5 h-5 text-gray-400" />
                    <input
                      type="time"
                      value={timeSlot}
                      onChange={e => handleTimeChange(index, e.target.value)}
                      className="border-2 border-slate-200 rounded-xl px-4 py-2 focus:border-blue-500 focus:outline-none text-base flex-1"
                      required
                    />
                    {medForm.times.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeTimeSlot(index)}
                        className="bg-rose-100 text-rose-600 px-3 py-2 rounded-xl text-sm font-bold text-center"
                      >
                        ลบเวลา
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={addTimeSlot}
                  className="text-blue-600 hover:underline text-md font-bold flex items-center gap-1.5"
                >
                  <PlusCircle className="w-5 h-5" />
                  <span>เพิ่มรอบทานยาอื่น ๆ</span>
                </button>
              </div>

              {/* Initial Medicine Quantities */}
              <div>
                <label className="block text-gray-700 text-md font-bold mb-1.5">จำนวนยาทั้งหมดคงเหลือในตลับ</label>
                <input
                  type="number"
                  min="0"
                  value={medForm.remainingQuantity}
                  onChange={e => setMedForm({ ...medForm, remainingQuantity: Number(e.target.value) })}
                  className="w-full border-2 border-slate-200 rounded-xl px-4 py-2.5 focus:border-blue-500 focus:outline-none text-base"
                />
              </div>

              {/* Instructions */}
              <div>
                <label className="block text-gray-700 text-md font-bold mb-1.5">คำอธิบายเพิ่มเติมวิธีการทานยา</label>
                <textarea
                  placeholder="เช่น ทานพร้อมอาหารเช้าทันที, ทานก่อนนอน"
                  value={medForm.description}
                  onChange={e => setMedForm({ ...medForm, description: e.target.value })}
                  className="w-full border-2 border-slate-200 rounded-xl px-4 py-2 focus:border-blue-500 focus:outline-none text-base h-20"
                ></textarea>
              </div>

              {/* Modal Buttons */}
              <div className="flex gap-3 justify-end pt-3">
                <button
                  type="button"
                  onClick={() => setIsMedModalOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-5 py-3 rounded-xl transition text-base"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3 rounded-xl transition text-base shadow"
                >
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating test audio button purely for patient accessibility check */}
      <div className="fixed bottom-6 right-6 z-30">
        <button
          id="btn-accessibility-sound"
          onClick={() => playBeep(523.25, 0.2)}
          className="bg-slate-850 hover:bg-slate-900 border border-slate-700 text-gray-300 w-14 h-14 rounded-full flex items-center justify-center shadow-lg hover:shadow-xl transition-all"
          title="ทดสอบระดับความดังตู้เสียงเตือน (Accessibility Device Test)"
        >
          <Volume2 className="w-7 h-7 text-white" />
        </button>
      </div>

    </div>
  );
}
