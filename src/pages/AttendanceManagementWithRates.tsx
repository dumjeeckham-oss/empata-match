import { Card, CardContent } from "@/components/ui/card";
import { auth } from "@/lib/firebase";
import AttendanceManagement from "@/pages/AttendanceManagementComplete";
import { AttendanceRateSettings } from "@/components/AttendanceRateSettings";
import { AttendanceAdminActions } from "@/components/AttendanceAdminActions";
import { AttendanceExcelPanel } from "@/components/AttendanceExcelPanel";

async function request(path: string, init?: RequestInit) { const token = await auth.currentUser?.getIdToken(); if (!token) throw new Error("관리자 로그인이 필요합니다."); const response = await fetch(`${(import.meta.env.VITE_ATTENDANCE_API_URL || "").replace(/\/+$/, "")}${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(init?.headers || {}) } }); const body = await response.json(); if (!response.ok) throw new Error(body.error || "요청에 실패했습니다."); return body; }
export default function AttendanceManagementWithRates() { return <div className="space-y-4"><Card><CardContent className="space-y-4 pt-6"><AttendanceRateSettings request={request} /><AttendanceAdminActions request={request} /><AttendanceExcelPanel request={request} /></CardContent></Card><AttendanceManagement /></div>; }
