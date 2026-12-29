import { NextResponse } from "next/server";

/** 採点は終わった。古い画面を開いたままの人にも、写真を受け取らずに知らせる */
export function POST() {
  return NextResponse.json({ error: "RoomScore AI は終わりました。" }, { status: 410 });
}
