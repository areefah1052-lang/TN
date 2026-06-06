/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum UserRole {
  PATIENT = "patient",
  CAREGIVER = "caregiver"
}

export interface User {
  id: string;
  username: string;
  role: UserRole;
  patientName?: string; // For patient to display their own real name
  caregiverPhone?: string; // Phone number to simulate alert routing
  patientsManaged?: string[]; // IDs of patients managed by this caregiver
}

export interface Medication {
  id: string;
  userId: string;
  name: string;
  times: string[]; // ["08:00", "13:00", "18:00", "21:00"]
  quantity: number;
  unit: string; // e.g. "เม็ด" (pills), "ช้อนชา", "แคปซูล"
  description: string; // e.g., "หลังอาหารทันที", "ก่อนนอน"
  remainingQuantity: number;
}

export enum IntakeStatus {
  PENDING = "pending",
  TAKEN_ON_TIME = "taken_on_time",
  TAKEN_LATE = "taken_late",
  MISSED = "missed"
}

export interface IntakeLog {
  id: string;
  userId: string;
  medicationId: string;
  medicationName: string;
  scheduledTime: string; // "08:00"
  date: string; // "YYYY-MM-DD"
  takenAt: string | null; // "YYYY-MM-DDTHH:mm:ssZ"
  status: IntakeStatus;
}

export interface CaregiverAlert {
  id: string;
  patientId: string;
  patientName: string;
  medicationName: string;
  scheduledTime: string;
  timeMissed: string;
  resolved: boolean;
}

export interface AnalyticsSummary {
  onTimeCount: number;
  lateCount: number;
  missedCount: number;
  complianceRate: number; // percentage
  aiRecommendation: string;
}
