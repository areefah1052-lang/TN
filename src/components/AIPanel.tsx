/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Brain, Sparkles, Loader2, RefreshCw, CheckCircle, AlertTriangle, Clock } from "lucide-react";
import { AnalyticsSummary } from "../types";

interface AIPanelProps {
  userId: string;
  onRefreshStats: () => void;
  onTimeCount: number;
  lateCount: number;
  missedCount: number;
  complianceRate: number;
}

export default function AIPanel({
  userId,
  onRefreshStats,
  onTimeCount,
  lateCount,
  missedCount,
  complianceRate
}: AIPanelProps) {
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<AnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchAIAnalysis = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/ai/analytics/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      });
      if (!response.ok) {
        throw new Error("ไม่สามารถเชื่อมต่อระบบวิเคราะห์ AI ได้ในขณะนี้");
      }
      const data = await response.json();
      setReport(data);
      onRefreshStats(); // Sync with dashboard stats if needed
    } catch (err: any) {
      setError(err?.message || "เกิดข้อผิดพลาดในการโหลดข้อมูล");
    } finally {
      setLoading(false);
    }
  };

  // Helper to format/render Thai text elegantly with basic Markdown headings and bullet points
  const formatText = (text: string) => {
    const lines = text.split("\n");
    return lines.map((line, index) => {
      const trimmed = line.trim();
      
      // Headings
      if (trimmed.startsWith("###")) {
        return (
          <h4 key={index} className="text-xl font-bold text-blue-900 mt-4 mb-2 border-b pb-1">
            {trimmed.replace("###", "").trim()}
          </h4>
        );
      }
      if (trimmed.startsWith("##")) {
        return (
          <h3 key={index} className="text-2xl font-bold text-blue-900 mt-5 mb-3">
            {trimmed.replace("##", "").trim()}
          </h3>
        );
      }
      if (trimmed.startsWith("#") || trimmed.startsWith("🎯") || trimmed.startsWith("💡") || trimmed.startsWith("🌟")) {
        return (
          <h2 key={index} className="text-2xl font-bold text-emerald-900 mt-5 mb-3 flex items-center gap-2">
            {trimmed.trim()}
          </h2>
        );
      }
      
      // Bullet points
      if (trimmed.startsWith("-") || trimmed.startsWith("•")) {
        // Find bold highlights inside bullets
        const cleanBullet = trimmed.substring(1).trim();
        return (
          <li key={index} className="text-lg text-gray-700 ml-4 mb-2 list-disc leading-relaxed">
            {renderBoldText(cleanBullet)}
          </li>
        );
      }

      // Standard paragraphs
      if (trimmed === "") return <div key={index} className="h-2"></div>;

      return (
        <p key={index} className="text-lg text-gray-700 leading-relaxed mb-3">
          {renderBoldText(trimmed)}
        </p>
      );
    });
  };

  // Render **bold text** blocks
  const renderBoldText = (str: string) => {
    const parts = str.split(/\*\*(.*?)\*\*/g);
    if (parts.length === 1) return str;
    
    return parts.map((part, i) => {
      if (i % 2 === 1) {
        return <strong key={i} className="font-semibold text-blue-950">{part}</strong>;
      }
      return part;
    });
  };

  return (
    <div id="ai-analytics-card" className="bg-gradient-to-br from-blue-50 to-emerald-50 border-2 border-blue-200 rounded-3xl p-6 shadow-sm">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 text-white p-2.5 rounded-2xl shadow-sm">
              <Brain className="w-8 h-8" id="ai-brain-icon" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-blue-900">AI สรุปรายงานยาส่วนบุคคล</h2>
              <p className="text-gray-600 text-base">ระบบปัญญาประดิษฐ์ช่วยวิเคราะห์และวิเคราะห์พฤติกรรมการทานยาของผู้สูงอายุ</p>
            </div>
          </div>
        </div>

        <button
          id="ai-generate-btn"
          onClick={fetchAIAnalysis}
          disabled={loading}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-bold px-6 py-4 rounded-2xl flex items-center justify-center gap-3 text-lg transition shadow-md hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0"
        >
          {loading ? (
            <>
              <Loader2 className="w-6 h-6 animate-spin" />
              <span>กำลังวิเคราะห์โดย AI...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-6 h-6 animate-pulse text-yellow-300" />
              <span>{report ? "ป้อนวิเคราะห์ใหม่อีกครั้ง" : "รับคำแนะนำการดูแลจาก AI"}</span>
            </>
          )}
        </button>
      </div>

      {/* Basic Metrics Display */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div id="score-compliance" className="bg-white p-4 rounded-2xl border border-blue-100 flex items-center gap-4">
          <div className="bg-emerald-100 text-emerald-800 rounded-xl p-3 text-2xl font-bold">
            {complianceRate}%
          </div>
          <div>
            <div className="text-sm text-gray-500">ความร่วมมือการทานยา</div>
            <div className="text-lg font-bold text-gray-800">
              {complianceRate >= 80 ? "เกณฑ์ดีเยี่ยม" : complianceRate >= 50 ? "เกณฑ์ปานกลาง" : "ต้องระวังด่วน!"}
            </div>
          </div>
        </div>

        <div id="score-ontime" className="bg-white p-4 rounded-2xl border border-blue-100 flex items-center gap-3">
          <CheckCircle className="w-6 h-6 text-emerald-500" />
          <div>
            <div className="text-sm text-gray-500">ตรงตามกำหนด</div>
            <div className="text-lg font-bold text-gray-800">{onTimeCount} ครั้ง</div>
          </div>
        </div>

        <div id="score-late" className="bg-white p-4 rounded-2xl border border-blue-100 flex items-center gap-3">
          <Clock className="w-6 h-6 text-yellow-500" />
          <div>
            <div className="text-sm text-gray-500">ทานสายกว่ากำหนด</div>
            <div className="text-lg font-bold text-gray-800">{lateCount} ครั้ง</div>
          </div>
        </div>

        <div id="score-missed" className="bg-white p-4 rounded-2xl border border-blue-100 flex items-center gap-3">
          <AlertTriangle className="w-6 h-6 text-rose-500" />
          <div>
            <div className="text-sm text-gray-500">ลืมรับประทานยา</div>
            <div className="text-lg font-bold text-gray-800">{missedCount} ครั้ง</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 text-rose-800 border border-rose-200 rounded-2xl p-4 text-base text-center mb-4">
          {error}
        </div>
      )}

      {/* AI Output Content */}
      {report ? (
        <div id="ai-recommendation-block" className="bg-white border-2 border-emerald-200 rounded-2xl p-6 shadow-inner relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-emerald-500 text-white text-xs font-bold px-3 py-1.5 rounded-bl-xl flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI GEMINI 3.5</span>
          </div>

          <div className="space-y-2 markdown-body text-gray-800">
            {formatText(report.aiRecommendation)}
          </div>
        </div>
      ) : (
        <div className="bg-blue-100/50 border border-dashed border-blue-300 text-gray-600 rounded-xl py-12 px-6 text-center text-lg flex flex-col items-center justify-center gap-3">
          <Brain className="w-12 h-12 text-blue-400 opacity-60" />
          <div>
            <p className="font-semibold text-blue-900">ยังไม่ได้เปิดรายงานคำแนะนำ</p>
            <p className="text-base text-blue-700/80 mt-1">กดปุ่ม “รับคำแนะนำการดูแลจาก AI” เพื่อให้ปัญญาประดิษฐ์วิเคราะห์สถิติล่าสุดของคุณตาประสิทธิ์</p>
          </div>
        </div>
      )}
    </div>
  );
}
