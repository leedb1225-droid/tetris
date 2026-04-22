import { NextResponse } from 'next/server';

// This is a Proxy Route to avoid CORS issues when fetching from Google Apps Script
const GS_URL = process.env.GS_URL || "https://script.google.com/macros/s/AKfycbz-FJLvzwcAQwvwF08L8o2SKLmtjYF168EOkhGnPV-oa7b91mNiSoMIzxFdVx5y9yg_OA/exec";

export const revalidate = 0; // Disable caching for this route

export async function GET() {
  try {
    // Add a timestamp to the URL to bypass any intermediate caching
    const dynamicUrl = `${GS_URL}?t=${Date.now()}`;
    const res = await fetch(dynamicUrl, { 
      cache: 'no-store',
    });
    
    if (!res.ok) {
      return NextResponse.json({ error: `GAS returned status ${res.status}` }, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (err: any) {
    console.error("Proxy Fetch Error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const res = await fetch(GS_URL, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" }
    });
    
    const text = await res.text();
    return NextResponse.json({ message: text });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
