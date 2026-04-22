"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";

// --- Constants ---
const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 30;

const COLORS: { [key: string]: string } = {
  I: "#00ffff",
  O: "#ffff00",
  T: "#9b59b6",
  L: "#e67e22",
  J: "#2980b9",
  S: "#2ecc71",
  Z: "#e74c3c",
};

const SHAPES: { [key: string]: number[][] } = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[0, 0, 0, 0], [0, 1, 1, 0], [0, 1, 1, 0], [0, 0, 0, 0]],
  T: [[0, 0, 0, 0], [0, 1, 1, 1], [0, 0, 1, 0], [0, 0, 0, 0]],
  L: [[0, 0, 0, 0], [0, 1, 1, 1], [0, 1, 0, 0], [0, 0, 0, 0]],
  J: [[0, 0, 0, 0], [0, 1, 1, 1], [0, 0, 0, 1], [0, 0, 0, 0]],
  S: [[0, 0, 0, 0], [0, 0, 1, 1], [0, 1, 1, 0], [0, 0, 0, 0]],
  Z: [[0, 0, 0, 0], [0, 1, 1, 0], [0, 0, 1, 1], [0, 0, 0, 0]],
};

const WIN_TARGET = 3;

// --- Google Sheets Configuration ---
// Replace with your actual Web App URL after deploying the Apps Script
const GS_URL = process.env.NEXT_PUBLIC_GS_URL || "https://script.google.com/macros/s/AKfycbz-FJLvzwcAQwvwF08L8o2SKLmtjYF168EOkhGnPV-oa7b91mNiSoMIzxFdVx5y9yg_OA/exec";

export default function TetrisGame() {
  const [gameState, setGameState] = useState<"START" | "PLAYING" | "PAUSED" | "GAMEOVER" | "FINISHED">("START");
  const [username, setUsername] = useState("");
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [lines, setLines] = useState(0);
  const [timer, setTimer] = useState(0);
  const [nextPiece, setNextPiece] = useState<string>("I");
  const [rankings, setRankings] = useState<any[]>([]);
  const [connectTime, setConnectTime] = useState("");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nextCanvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number | undefined>(undefined);
  const lastTimeRef = useRef<number | undefined>(undefined);
  const dropCounterRef = useRef(0);
  
  // Game state refs for logic
  const gridRef = useRef<(string | null)[][]>(Array.from({ length: ROWS }, () => Array(COLS).fill(null)));
  const pieceRef = useRef({ pos: { x: 3, y: 0 }, matrix: SHAPES["I"], type: "I" });
  const nextPieceRef = useRef<string>("I");
  const scoreRef = useRef(0);
  const linesRef = useRef(0);
  const isPausedRef = useRef(false);
  const timerRef = useRef(0);

  const initGame = () => {
    gridRef.current = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    scoreRef.current = 0;
    linesRef.current = 0;
    setScore(0);
    setLines(0);
    setLevel(1);
    setTimer(0);
    timerRef.current = 0;
    const first = randomPiece();
    const second = randomPiece();
    pieceRef.current = { pos: { x: 3, y: 0 }, matrix: SHAPES[first], type: first };
    nextPieceRef.current = second;
    setNextPiece(second);
    setConnectTime(new Date().toISOString().replace('T', ' ').split('.')[0]); // YYYY-MM-DD HH:mm:ss
  };

  const fetchRankings = async () => {
    if (GS_URL.includes("YOUR_WEB_APP_URL")) {
      console.log("[DEBUG] GS_URL is not set");
      return;
    }
    try {
      console.log("[DEBUG] Fetching rankings from internal API proxy...");
      const res = await fetch("/api/rankings");
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const data = await res.json();
      
      // Client-side sorting as a safety measure
      const sorted = (data || []).sort((a: any, b: any) => {
        return timeToSeconds(a.finishTime) - timeToSeconds(b.finishTime);
      });
      
      setRankings(sorted);
    } catch (err) {
      console.error("[DEBUG] Failed to fetch rankings", err);
    }
  };

  const timeToSeconds = (timeStr: any) => {
    if (!timeStr) return 999999;
    const str = String(timeStr);
    
    // Handle ISO string
    if (str.includes('T') && str.endsWith('Z')) {
      const date = new Date(str);
      return date.getUTCHours() * 3600 + date.getUTCMinutes() * 60 + date.getUTCSeconds();
    }
    
    // Handle MM:SS or HH:MM:SS
    const parts = str.split(':');
    if (parts.length === 2) {
      return parseInt(parts[0]) * 60 + parseInt(parts[1]);
    } else if (parts.length === 3) {
      return parseInt(parts[0]) * 3600 + parseInt(parts[1]) * 60 + parseInt(parts[2]);
    }
    return parseInt(str) || 999999;
  };

  const saveRanking = async (timeStr: string) => {
    if (GS_URL.includes("YOUR_WEB_APP_URL")) {
      console.log("[DEBUG] GS_URL is not set, skipping save");
      return;
    }
    const body = {
      timestamp: connectTime,
      name: username,
      finishTime: timeStr
    };
    try {
      console.log("[DEBUG] Saving ranking via internal API proxy...");
      await fetch("/api/rankings", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" }
      });
      console.log("[DEBUG] Save request successful");
      // Wait a bit then fetch new rankings
      setTimeout(fetchRankings, 2000);
    } catch (err) {
      console.error("[DEBUG] Failed to save ranking", err);
    }
  };

  const randomPiece = () => {
    const keys = Object.keys(SHAPES);
    return keys[Math.floor(Math.random() * keys.length)];
  };

  const rotate = (matrix: number[][]) => {
    const m = matrix.map((row, i) =>
      matrix.map(col => col[i]).reverse()
    );
    return m;
  };

  const collide = (grid: (string | null)[][], piece: any) => {
    const [m, o] = [piece.matrix, piece.pos];
    for (let y = 0; y < m.length; ++y) {
      for (let x = 0; x < m[y].length; ++x) {
        if (m[y][x] !== 0 && (grid[y + o.y] && grid[y + o.y][x + o.x]) !== null) {
          return true;
        }
      }
    }
    return false;
  };

  const merge = (grid: (string | null)[][], piece: any) => {
    piece.matrix.forEach((row: number[], y: number) => {
      row.forEach((value, x) => {
        if (value !== 0) {
          grid[y + piece.pos.y][x + piece.pos.x] = piece.type;
        }
      });
    });
  };

  const gridSweep = () => {
    let rowCount = 1;
    let linesCleared = 0;
    outer: for (let y = gridRef.current.length - 1; y > 0; --y) {
      for (let x = 0; x < gridRef.current[y].length; ++x) {
        if (gridRef.current[y][x] === null) {
          continue outer;
        }
      }
      const row = gridRef.current.splice(y, 1)[0].fill(null);
      gridRef.current.unshift(row);
      ++y;
      linesCleared++;
    }

    if (linesCleared > 0) {
      const scoreMap: any = { 1: 100, 2: 300, 3: 500, 4: 800 };
      scoreRef.current += scoreMap[linesCleared] * level;
      linesRef.current += linesCleared;
      setScore(scoreRef.current);
      setLines(linesRef.current);
      if (linesRef.current >= WIN_TARGET) {
        setGameState("FINISHED");
        saveRanking(formatTime(timerRef.current));
      }
      if (linesRef.current > 0 && linesRef.current % 10 === 0) {
        setLevel(prev => Math.min(prev + 1, 15));
      }
    }
  };

  const drop = () => {
    pieceRef.current.pos.y++;
    if (collide(gridRef.current, pieceRef.current)) {
      pieceRef.current.pos.y--;
      merge(gridRef.current, pieceRef.current);
      gridSweep();
      resetPiece();
    }
    dropCounterRef.current = 0;
  };

  const hardDrop = () => {
    while (!collide(gridRef.current, pieceRef.current)) {
      pieceRef.current.pos.y++;
    }
    pieceRef.current.pos.y--;
    merge(gridRef.current, pieceRef.current);
    gridSweep();
    resetPiece();
  };

  const resetPiece = () => {
    const type = nextPieceRef.current;
    pieceRef.current.type = type;
    pieceRef.current.matrix = SHAPES[type];
    pieceRef.current.pos.y = 0;
    pieceRef.current.pos.x = 3;
    
    const next = randomPiece();
    nextPieceRef.current = next;
    setNextPiece(next);

    if (collide(gridRef.current, pieceRef.current)) {
      setGameState("GAMEOVER");
    }
  };

  const move = (dir: number) => {
    pieceRef.current.pos.x += dir;
    if (collide(gridRef.current, pieceRef.current)) {
      pieceRef.current.pos.x -= dir;
    }
  };

  const playerRotate = () => {
    const pos = pieceRef.current.pos.x;
    let offset = 1;
    const m = rotate(pieceRef.current.matrix);
    pieceRef.current.matrix = m;
    while (collide(gridRef.current, pieceRef.current)) {
      pieceRef.current.pos.x += offset;
      offset = -(offset + (offset > 0 ? 1 : -1));
      if (offset > pieceRef.current.matrix[0].length) {
        pieceRef.current.matrix = rotate(rotate(rotate(m))); // rotate back
        pieceRef.current.pos.x = pos;
        return;
      }
    }
  };

  const update = useCallback((time = 0) => {
    if (gameState === "PLAYING" && !isPausedRef.current) {
      const deltaTime = time - (lastTimeRef.current || time);
      lastTimeRef.current = time;
      dropCounterRef.current += deltaTime;
      
      const dropInterval = Math.max(100, 1000 - (level - 1) * 100);
      if (dropCounterRef.current > dropInterval) {
        drop();
      }
      
      draw();
    }
    requestRef.current = requestAnimationFrame(update);
  }, [gameState, level]);

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Clear
    ctx.fillStyle = "#121212";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid lines
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * BLOCK_SIZE, 0);
      ctx.lineTo(x * BLOCK_SIZE, ROWS * BLOCK_SIZE);
      ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * BLOCK_SIZE);
      ctx.lineTo(COLS * BLOCK_SIZE, y * BLOCK_SIZE);
      ctx.stroke();
    }

    // Grid
    gridRef.current.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value) {
          ctx.fillStyle = COLORS[value];
          ctx.fillRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
          ctx.strokeStyle = "#000";
          ctx.strokeRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
        }
      });
    });

    // Piece
    const p = pieceRef.current;
    p.matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value !== 0) {
          ctx.fillStyle = COLORS[p.type];
          ctx.fillRect((p.pos.x + x) * BLOCK_SIZE, (p.pos.y + y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
          ctx.strokeStyle = "#000";
          ctx.strokeRect((p.pos.x + x) * BLOCK_SIZE, (p.pos.y + y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
        }
      });
    });

    // Draw Next Piece
    const nCanvas = nextCanvasRef.current;
    if (nCanvas) {
      const nCtx = nCanvas.getContext("2d");
      if (nCtx) {
        nCtx.fillStyle = "#121212";
        nCtx.fillRect(0, 0, nCanvas.width, nCanvas.height);
        const m = SHAPES[nextPieceRef.current];
        m.forEach((row, y) => {
          row.forEach((val, x) => {
            if (val) {
              nCtx.fillStyle = COLORS[nextPieceRef.current];
              nCtx.fillRect(25 + x * BLOCK_SIZE, 25 + y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
              nCtx.strokeStyle = "#000";
              nCtx.strokeRect(25 + x * BLOCK_SIZE, 25 + y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
            }
          });
        });
      }
    }
  };

  useEffect(() => {
    fetchRankings();
    requestRef.current = requestAnimationFrame(update);
    return () => cancelAnimationFrame(requestRef.current!);
  }, [update]);

  useEffect(() => {
    let interval: any;
    if (gameState === "PLAYING" && !isPausedRef.current) {
      interval = setInterval(() => {
        timerRef.current += 1;
        setTimer(timerRef.current);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [gameState]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (gameState !== "PLAYING" || isPausedRef.current) return;
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowDown") { drop(); setScore(s => s + 1); }
      if (e.key === "ArrowUp") playerRotate();
      if (e.key === " ") hardDrop();
      if (e.key === "p") { togglePause(); }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [gameState]);

  const togglePause = () => {
    isPausedRef.current = !isPausedRef.current;
    setGameState(isPausedRef.current ? "PAUSED" : "PLAYING");
  };

  const formatTime = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    // Using HH:MM:SS format to ensure Google Sheets interprets it as [Hours]:[Minutes]:[Seconds]
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const displayTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const formatRankingTime = (timeStr: any) => {
    if (!timeStr) return "--:--";
    const str = String(timeStr);
    
    // Robust ISO handling (e.g. "1899-12-29T15:32:08.000Z")
    if (str.includes('T') && str.endsWith('Z')) {
      try {
        const timePart = str.split('T')[1].split('.')[0]; // "15:32:08"
        const parts = timePart.split(':');
        // KST (UTC+9) logic: 15:xx:xx UTC is 00:xx:xx local 
        if (parseInt(parts[0]) >= 15) {
          return `${parts[1].padStart(2, '0')}:${parts[2].padStart(2, '0')}`;
        }
        // If it's something like 00:00:08
        return `${parts[1].padStart(2, '0')}:${parts[2].padStart(2, '0')}`;
      } catch (e) {
        return str;
      }
    }
    
    // Handle HH:MM:SS -> MM:SS
    const parts = str.split(':');
    if (parts.length === 3) {
      const totalMins = parseInt(parts[0]) * 60 + parseInt(parts[1]);
      return `${totalMins.toString().padStart(2, '0')}:${parts[2].padStart(2, '0')}`;
    }
    
    return str;
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans flex flex-col items-center">
      {gameState === "START" && (
        <div className="flex-1 flex flex-col items-center justify-center space-y-8">
          <h1 className="text-6xl font-bold text-[#3498db] tracking-widest drop-shadow-[0_0_10px_rgba(52,152,219,0.5)]">TETRIS</h1>
          <div className="bg-[#1a1a1a] p-8 rounded-xl border-2 border-[#3498db] shadow-2xl flex flex-col items-center space-y-4">
            <label className="text-xl">이름을 입력하세요</label>
            <input 
              type="text" 
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="bg-[#222] border-2 border-[#3498db] rounded px-4 py-2 text-center text-xl focus:outline-none"
              placeholder="Username"
            />
            <button 
              onClick={() => { if(username.trim()){ initGame(); setGameState("PLAYING"); } }}
              className="mt-4 px-8 py-3 bg-[#2ecc71] hover:bg-[#27ae60] transition-colors rounded-full text-2xl font-bold"
            >
              게 임 시 작
            </button>
            
            <div className="mt-8 w-full border-t border-gray-700 pt-6">
              <h3 className="text-[#3498db] text-xl font-bold mb-4 text-center">TOP 3 RANKING</h3>
              <div className="space-y-2">
                {rankings.length === 0 ? (
                  <p className="text-gray-500 text-center">Loading rankings...</p>
                ) : (
                  rankings.map((r, i) => (
                    <div key={i} className="flex justify-between bg-[#222] px-4 py-2 rounded">
                      <span>{i+1}위. {r.name}</span>
                      <span className="text-[#2ecc71] font-mono">{formatRankingTime(r.finishTime)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
          <footer className="absolute bottom-10 text-gray-500 text-sm">
            AI코딩을활용한창의적앱개발 | 수학과 | 이다빈
          </footer>
        </div>
      )}

      {(gameState === "PLAYING" || gameState === "PAUSED" || gameState === "GAMEOVER" || gameState === "FINISHED") && (
        <div className="flex-1 flex flex-col items-center w-full max-w-4xl p-8 relative">
          <div className="flex gap-12 w-full justify-center">
            {/* Game Canvas */}
            <div className="relative border-4 border-[#2c3e50] rounded-lg shadow-[0_0_30px_rgba(0,0,0,0.5)] overflow-hidden">
              <canvas 
                ref={canvasRef} 
                width={COLS * BLOCK_SIZE} 
                height={ROWS * BLOCK_SIZE} 
              />
              {gameState === "PAUSED" && (
                <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center">
                  <h2 className="text-4xl font-bold mb-4">PAUSED</h2>
                  <p>P키를 눌러 재개하세요</p>
                </div>
              )}
            </div>

            {/* Sidebar */}
            <div className="flex flex-col space-y-6 w-64">
              <div className="bg-[#1a1a1a] p-4 rounded-lg border-2 border-[#2c3e50]">
                <p className="text-gray-400 text-sm mb-1 uppercase tracking-wider">Player</p>
                <p className="text-xl font-bold">{username}</p>
              </div>
              
              <div className="bg-[#1a1a1a] p-4 rounded-lg border-2 border-[#2c3e50] flex flex-col gap-2">
                <div className="flex justify-between items-center">
                  <span className="text-gray-400 uppercase tracking-wider text-xs">Score</span>
                  <span className="text-2xl font-bold text-[#3498db]">{score}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-400 uppercase tracking-wider text-xs">Level</span>
                  <span className="text-xl">{level}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-400 uppercase tracking-wider text-xs">Lines</span>
                  <span className="text-xl">{lines} / {WIN_TARGET}</span>
                </div>
                <div className="flex justify-between items-center mt-2 pt-2 border-t border-gray-700">
                  <span className="text-[#3498db] uppercase tracking-wider text-xs font-bold">Time</span>
                  <span className="text-xl font-mono">{displayTime(timer)}</span>
                </div>
              </div>

              <div className="bg-[#1a1a1a] p-4 rounded-lg border-2 border-[#2c3e50]">
                <p className="text-gray-400 text-xs mb-2 uppercase tracking-wider">Next Piece</p>
                <canvas ref={nextCanvasRef} width={150} height={150} />
              </div>

              <div className="flex flex-col gap-2 mt-auto">
                <button 
                  onClick={togglePause}
                  className="w-full py-2 bg-[#f1c40f] hover:bg-[#d4ac0d] text-black font-bold rounded transition-colors"
                >
                  {gameState === "PAUSED" ? "RESUME" : "PAUSE"}
                </button>
                <button 
                  onClick={() => { setGameState("START"); setUsername(""); }}
                  className="w-full py-2 bg-[#e74c3c] hover:bg-[#c0392b] font-bold rounded transition-colors"
                >
                  RESTART
                </button>
                <button 
                  onClick={() => window.close()}
                  className="w-full py-2 bg-gray-600 hover:bg-gray-700 font-bold rounded transition-colors"
                >
                  QUIT
                </button>
              </div>
            </div>
          </div>

          {/* Overlays */}
          {(gameState === "GAMEOVER" || gameState === "FINISHED") && (
            <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center z-50">
              <h2 className={`text-6xl font-black mb-8 ${gameState === "FINISHED" ? "text-[#2ecc71]" : "text-[#e74c3c] animate-pulse"}`}>
                {gameState === "FINISHED" ? "MISSION COMPLETE!" : "GAME OVER"}
              </h2>
              <div className="bg-[#1a1a1a] p-8 rounded-2xl border-2 border-gray-700 space-y-4 text-center">
                <p className="text-2xl">최종 점수: <span className="font-bold text-[#3498db]">{score}</span></p>
                {gameState === "FINISHED" && (
                  <p className="text-2xl">완료 시간: <span className="font-bold text-[#2ecc71]">{displayTime(timerRef.current)}</span></p>
                )}
                {gameState === "FINISHED" && (
                  <div className="mt-6 pt-6 border-t border-gray-700 w-full">
                    <h3 className="text-[#3498db] text-xl font-bold mb-4">현재 실시간 순위</h3>
                    <div className="space-y-2 max-w-xs mx-auto">
                      {rankings.slice(0, 3).map((r, i) => (
                        <div key={i} className="flex justify-between bg-[#222] px-4 py-2 rounded text-sm">
                          <span>{i+1}위. {r.name}</span>
                          <span className="text-[#2ecc71] font-mono">{formatRankingTime(r.finishTime)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <button 
                  onClick={() => { setGameState("START"); setUsername(""); }}
                  className="mt-6 px-10 py-4 bg-[#2ecc71] hover:bg-[#27ae60] text-2xl font-bold rounded-full transition-transform hover:scale-105"
                >
                  다시 시작
                </button>
              </div>
            </div>
          )}

          <footer className="mt-auto pt-10 text-gray-500 text-sm">
            AI코딩을활용한창의적앱개발 | 수학과 | 이다빈
          </footer>
        </div>
      )}
    </div>
  );
}
