import pygame
import random
import time
import json
import urllib.request
import threading
from datetime import datetime

# --- Google Sheets Configuration ---
# Replace with your actual Web App URL after deploying the Apps Script
GS_URL = "https://script.google.com/macros/s/AKfycbyd7M5uuAdk8ivCJOr63NhwegAFu6aNqyKJ_xRCAdudB2cA8FHybxjBIBQlvCusGDNGOA/exec"

def is_url_set():
    return "YOUR_WEB_APP_URL" not in GS_URL and "script.google.com" in GS_URL

# --- Constants and Configuration ---
SCREEN_WIDTH = 800
SCREEN_HEIGHT = 600
GRID_SIZE = 30
COLUMNS = 10
ROWS = 20
SIDEBAR_WIDTH = 250

# Colors (Premium Palette)
BLACK = (18, 18, 18)
WHITE = (236, 240, 241)
GRAY = (44, 62, 80)
GRID_LINE = (35, 35, 35)
ACCENT = (52, 152, 219)

# Tetromino Colors
COLORS = {
    'I': (0, 255, 255),    # Cyan
    'O': (255, 255, 0),    # Yellow
    'T': (155, 89, 182),   # Purple
    'L': (230, 126, 34),   # Orange
    'J': (41, 128, 185),   # Blue
    'S': (46, 204, 113),   # Green
    'Z': (231, 76, 60)     # Red
}

# Tetromino Shapes
SHAPES = {
    'I': [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
    'O': [[0,0,0,0],[0,1,1,0],[0,1,1,0],[0,0,0,0]],
    'T': [[0,0,0,0],[0,1,1,1],[0,0,1,0],[0,0,0,0]],
    'L': [[0,0,0,0],[0,1,1,1],[0,1,0,0],[0,0,0,0]],
    'J': [[0,0,0,0],[0,1,1,1],[0,0,0,1],[0,0,0,0]],
    'S': [[0,0,0,0],[0,0,1,1],[0,1,1,0],[0,0,0,0]],
    'Z': [[0,0,0,0],[0,1,1,0],[0,0,1,1],[0,0,0,0]]
}

class Tetromino:
    def __init__(self):
        self.shape_key = random.choice(list(SHAPES.keys()))
        self.matrix = [row[:] for row in SHAPES[self.shape_key]]
        self.color = COLORS[self.shape_key]
        self.x = 3
        self.y = 0

    def rotate(self):
        # Transpose and reverse rows for clockwise rotation
        new_matrix = [[self.matrix[y][x] for y in range(len(self.matrix))] for x in range(len(self.matrix[0]) - 1, -1, -1)]
        return new_matrix

class Button:
    def __init__(self, x, y, width, height, text, color, hover_color, action=None):
        self.rect = pygame.Rect(x, y, width, height)
        self.text = text
        self.color = color
        self.hover_color = hover_color
        self.action = action

    def draw(self, screen, font):
        mouse_pos = pygame.mouse.get_pos()
        color = self.hover_color if self.rect.collidepoint(mouse_pos) else self.color
        pygame.draw.rect(screen, color, self.rect, border_radius=8)
        text_surf = font.render(self.text, True, WHITE)
        text_rect = text_surf.get_rect(center=self.rect.center)
        screen.blit(text_surf, text_rect)

    def is_clicked(self, pos):
        return self.rect.collidepoint(pos)

class TetrisGame:
    def __init__(self):
        pygame.init()
        self.screen = pygame.display.set_mode((SCREEN_WIDTH, SCREEN_HEIGHT))
        pygame.display.set_caption("Premium Tetris")
        self.clock = pygame.time.Clock()
        self.font_main = pygame.font.SysFont('Malgun Gothic', 24)
        self.font_large = pygame.font.SysFont('Malgun Gothic', 48, bold=True)
        self.font_small = pygame.font.SysFont('Malgun Gothic', 18)
        
        self.top_scores = []
        self.fetch_top_scores()
        
        self.reset_state()
        self.game_state = "START_SCREEN" # START_SCREEN, PLAYING, PAUSED, GAME_OVER, FINISHED
        self.username = ""
        self.input_active = True

    def reset_state(self):
        self.grid = [[None for _ in range(COLUMNS)] for _ in range(ROWS)]
        self.current_piece = Tetromino()
        self.next_piece = Tetromino()
        self.score = 0
        self.level = 1
        self.lines_cleared_total = 0
        self.lines_for_win_target = 3  # Custom rule: game ends at 3 lines
        self.game_start_time = 0
        self.elapsed_time = 0
        self.pause_start_time = 0
        self.total_paused_time = 0
        self.level_lines = 0
        self.paused = False
        self.game_over = False
        self.last_fall_time = pygame.time.get_ticks()
        self.game_connect_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        self.score_saved = False

    def get_fall_speed(self):
        speed = 1000 - (self.level - 1) * 100
        return max(100, speed)

    def check_collision(self, dx=0, dy=0, matrix=None):
        if matrix is None:
            matrix = self.current_piece.matrix
        
        for y, row in enumerate(matrix):
            for x, val in enumerate(row):
                if val:
                    new_x = self.current_piece.x + x + dx
                    new_y = self.current_piece.y + y + dy
                    
                    if not (0 <= new_x < COLUMNS and 0 <= new_y < ROWS):
                        return True
                    if self.grid[new_y][new_x]:
                        return True
        return False

    def lock_piece(self):
        for y, row in enumerate(self.current_piece.matrix):
            for x, val in enumerate(row):
                if val:
                    self.grid[self.current_piece.y + y][self.current_piece.x + x] = self.current_piece.color
        
        self.clear_lines()
        self.current_piece = self.next_piece
        self.next_piece = Tetromino()
        
        if self.check_collision():
            self.game_state = "GAME_OVER"

    def clear_lines(self):
        lines_to_clear = []
        for y in range(ROWS):
            if all(self.grid[y]):
                lines_to_clear.append(y)
        
        count = len(lines_to_clear)
        if count > 0:
            for y in lines_to_clear:
                del self.grid[y]
                self.grid.insert(0, [None for _ in range(COLUMNS)])
            
            # Scoring
            score_map = {1: 100, 2: 300, 3: 500, 4: 800}
            self.score += score_map.get(count, 0) * self.level
            
            self.lines_cleared_total += count
            self.level_lines += count
            
            # Level System
            if self.level_lines >= 10:
                if self.level < 15:
                    self.level += 1
                self.level_lines %= 10
            
            # Custom Win Condition
            if self.lines_cleared_total >= self.lines_for_win_target:
                self.game_state = "FINISHED"
                self.elapsed_time = pygame.time.get_ticks() - self.game_start_time - self.total_paused_time
                if not self.score_saved:
                    self.save_score()
                    self.score_saved = True

    def hard_drop(self):
        while not self.check_collision(dy=1):
            self.current_piece.y += 1
        self.lock_piece()

    def fetch_top_scores(self):
        def _fetch():
            if "YOUR_WEB_APP_URL" in GS_URL:
                print("[DEBUG] GS_URL이 설정되지 않았습니다.")
                return
            try:
                print(f"[DEBUG] Fetching scores from: {GS_URL}")
                with urllib.request.urlopen(GS_URL) as response:
                    data = response.read().decode('utf-8')
                    self.top_scores = json.loads(data)
                    print(f"[DEBUG] Scores fetched: {len(self.top_scores)} entries")
            except Exception as e:
                print(f"[DEBUG] Error fetching scores: {e}")

        threading.Thread(target=_fetch, daemon=True).start()

    def save_score(self):
        def _save():
            if "YOUR_WEB_APP_URL" in GS_URL:
                print("[DEBUG] GS_URL이 설정되지 않아 저장을 건너뜁니다.")
                return
            data = {
                "timestamp": self.game_connect_time,
                "name": self.username,
                "finishTime": self.format_time(self.elapsed_time)
            }
            try:
                print(f"[DEBUG] Saving score to: {GS_URL}")
                req = urllib.request.Request(
                    GS_URL,
                    data=json.dumps(data).encode('utf-8'),
                    headers={'Content-Type': 'application/json'},
                    method='POST'
                )
                with urllib.request.urlopen(req) as response:
                    resp_data = response.read().decode('utf-8')
                    print(f"[DEBUG] Server Response: {resp_data}")
                    self.fetch_top_scores()
            except Exception as e:
                print(f"[DEBUG] Error saving score: {e}")

        threading.Thread(target=_save, daemon=True).start()

    def format_time(self, ms):
        seconds = int(ms // 1000)
        minutes = seconds // 60
        seconds %= 60
        return f"{minutes:02d}:{seconds:02d}"

    def format_time_from_api(self, time_str):
        if not time_str: return "--:--"
        if isinstance(time_str, (int, float)):
            return self.format_time(time_str * 1000)
        
        # Handle ISO string from GAS (e.g., "1899-12-29T15:32:08.000Z")
        if isinstance(time_str, str) and "T" in time_str and "Z" in time_str:
            try:
                # The time part is usually "HH:MM:SS"
                time_part = time_str.split("T")[1].split(".")[0]
                h, m, s = map(int, time_part.split(":"))
                # If it's a duration from 1899 epoch, h:m:s is the duration
                # But we just want MM:SS usually
                return f"{m:02d}:{s:02d}"
            except:
                return time_str
        return str(time_str)

    def draw_grid(self):
        # Draw background grid
        origin_x = 50
        origin_y = 50
        
        pygame.draw.rect(self.screen, BLACK, (origin_x, origin_y, COLUMNS * GRID_SIZE, ROWS * GRID_SIZE))
        
        # Border
        pygame.draw.rect(self.screen, GRAY, (origin_x - 2, origin_y - 2, COLUMNS * GRID_SIZE + 4, ROWS * GRID_SIZE + 4), 2)

        for x in range(COLUMNS):
            for y in range(ROWS):
                cell_rect = (origin_x + x * GRID_SIZE, origin_y + y * GRID_SIZE, GRID_SIZE, GRID_SIZE)
                pygame.draw.rect(self.screen, GRID_LINE, cell_rect, 1)
                
                # Locked blocks
                if self.grid[y][x]:
                    pygame.draw.rect(self.screen, self.grid[y][x], cell_rect)
                    pygame.draw.rect(self.screen, BLACK, cell_rect, 1)

        # Current piece
        if self.current_piece:
            for y, row in enumerate(self.current_piece.matrix):
                for x, val in enumerate(row):
                    if val:
                        pos_x = origin_x + (self.current_piece.x + x) * GRID_SIZE
                        pos_y = origin_y + (self.current_piece.y + y) * GRID_SIZE
                        if pos_y >= origin_y:
                            pygame.draw.rect(self.screen, self.current_piece.color, (pos_x, pos_y, GRID_SIZE, GRID_SIZE))
                            pygame.draw.rect(self.screen, BLACK, (pos_x, pos_y, GRID_SIZE, GRID_SIZE), 1)

    def draw_sidebar(self):
        sidebar_x = 400
        
        # Username
        name_text = self.font_main.render(f"Player: {self.username}", True, WHITE)
        self.screen.blit(name_text, (sidebar_x, 50))
        
        # Score, Level, Lines
        score_text = self.font_main.render(f"Score: {self.score}", True, WHITE)
        self.screen.blit(score_text, (sidebar_x, 100))
        
        level_text = self.font_main.render(f"Level: {self.level}", True, WHITE)
        self.screen.blit(level_text, (sidebar_x, 140))
        
        lines_text = self.font_main.render(f"Lines: {self.lines_cleared_total} / {self.lines_for_win_target}", True, WHITE)
        self.screen.blit(lines_text, (sidebar_x, 180))
        
        # Timer
        if self.game_state == "PLAYING":
            current_t = pygame.time.get_ticks() - self.game_start_time - self.total_paused_time
        elif self.game_state == "PAUSED":
            current_t = self.pause_start_time - self.game_start_time - self.total_paused_time
        else:
            current_t = self.elapsed_time
            
        timer_text = self.font_main.render(f"Time: {self.format_time(current_t)}", True, ACCENT)
        self.screen.blit(timer_text, (sidebar_x, 220))

        # Next Piece Preview
        next_label = self.font_main.render("NEXT", True, WHITE)
        self.screen.blit(next_label, (sidebar_x, 280))
        
        pygame.draw.rect(self.screen, GRAY, (sidebar_x, 320, 150, 150), 2)
        if self.next_piece:
            # Center the next piece in the preview box
            for y, row in enumerate(self.next_piece.matrix):
                for x, val in enumerate(row):
                    if val:
                        px = sidebar_x + 35 + x * GRID_SIZE
                        py = 320 + 35 + y * GRID_SIZE
                        pygame.draw.rect(self.screen, self.next_piece.color, (px, py, GRID_SIZE, GRID_SIZE))
                        pygame.draw.rect(self.screen, BLACK, (px, py, GRID_SIZE, GRID_SIZE), 1)

    def draw_footer(self):
        # Footer text: Subject, Department, Name
        footer_text = "AI코딩을활용한창의적앱개발 | 수학과 | 이다빈"
        surf = self.font_small.render(footer_text, True, (150, 150, 150))
        rect = surf.get_rect(center=(SCREEN_WIDTH // 2, SCREEN_HEIGHT - 30))
        self.screen.blit(surf, rect)

    def run(self):
        running = True
        
        # Buttons
        btn_start = Button(300, 350, 200, 50, "게 임 시 작", (46, 204, 113), (39, 174, 96))
        btn_pause = Button(400, 500, 100, 40, "PAUSE", (241, 196, 15), (218, 165, 32))
        btn_restart = Button(520, 500, 120, 40, "RESTART", (231, 76, 60), (192, 57, 43))
        btn_quit = Button(660, 500, 100, 40, "QUIT", (127, 140, 141), (149, 165, 166))
        
        btn_finish_restart = Button(300, 400, 200, 50, "다시 시작", (46, 204, 113), (39, 174, 96))

        while running:
            current_time = pygame.time.get_ticks()
            self.screen.fill(BLACK)

            for event in pygame.event.get():
                if event.type == pygame.QUIT:
                    running = False
                
                if self.game_state == "START_SCREEN":
                    if event.type == pygame.KEYDOWN:
                        if event.key == pygame.K_BACKSPACE:
                            self.username = self.username[:-1]
                        elif event.key == pygame.K_RETURN:
                            if self.username.strip():
                                self.game_state = "PLAYING"
                                self.game_start_time = pygame.time.get_ticks()
                        else:
                            if len(self.username) < 15:
                                self.username += event.unicode
                    
                    if event.type == pygame.MOUSEBUTTONDOWN:
                        if btn_start.is_clicked(event.pos) and self.username.strip():
                            self.game_state = "PLAYING"
                            self.game_start_time = pygame.time.get_ticks()

                elif self.game_state == "PLAYING":
                    if event.type == pygame.KEYDOWN:
                        if event.key == pygame.K_LEFT:
                            if not self.check_collision(dx=-1): self.current_piece.x -= 1
                        elif event.key == pygame.K_RIGHT:
                            if not self.check_collision(dx=1): self.current_piece.x += 1
                        elif event.key == pygame.K_DOWN:
                            if not self.check_collision(dy=1): 
                                self.current_piece.y += 1
                                self.score += 1
                        elif event.key == pygame.K_UP:
                            new_m = self.current_piece.rotate()
                            if not self.check_collision(matrix=new_m):
                                self.current_piece.matrix = new_m
                        elif event.key == pygame.K_SPACE:
                            self.hard_drop()
                        elif event.key == pygame.K_p:
                            self.paused = True
                            self.pause_start_time = pygame.time.get_ticks()
                            self.game_state = "PAUSED"
                        elif event.key == pygame.K_ESCAPE:
                            running = False

                    if event.type == pygame.MOUSEBUTTONDOWN:
                        if btn_pause.is_clicked(event.pos):
                            self.paused = True
                            self.pause_start_time = pygame.time.get_ticks()
                            self.game_state = "PAUSED"
                        if btn_restart.is_clicked(event.pos):
                            self.reset_state()
                            self.game_state = "START_SCREEN"
                            self.username = ""
                        if btn_quit.is_clicked(event.pos):
                            running = False

                elif self.game_state == "PAUSED":
                    if event.type == pygame.KEYDOWN:
                        if event.key == pygame.K_p:
                            self.total_paused_time += pygame.time.get_ticks() - self.pause_start_time
                            self.paused = False
                            self.game_state = "PLAYING"
                    if event.type == pygame.MOUSEBUTTONDOWN:
                        if btn_pause.is_clicked(event.pos):
                            self.total_paused_time += pygame.time.get_ticks() - self.pause_start_time
                            self.paused = False
                            self.game_state = "PLAYING"
                        if btn_restart.is_clicked(event.pos):
                            self.reset_state()
                            self.game_state = "START_SCREEN"
                            self.username = ""
                        if btn_quit.is_clicked(event.pos):
                            running = False

                elif self.game_state == "GAME_OVER" or self.game_state == "FINISHED":
                    if event.type == pygame.KEYDOWN:
                        if event.key == pygame.K_r:
                            self.reset_state()
                            self.game_state = "START_SCREEN"
                            self.username = ""
                    if event.type == pygame.MOUSEBUTTONDOWN:
                        if btn_finish_restart.is_clicked(event.pos):
                            self.reset_state()
                            self.game_state = "START_SCREEN"
                            self.username = ""

            # --- Logic ---
            if self.game_state == "PLAYING" and not self.paused:
                if current_time - self.last_fall_time > self.get_fall_speed():
                    if not self.check_collision(dy=1):
                        self.current_piece.y += 1
                    else:
                        self.lock_piece()
                    self.last_fall_time = current_time

            # --- Rendering ---
            if self.game_state == "START_SCREEN":
                title_surf = self.font_large.render("TETRIS", True, ACCENT)
                title_rect = title_surf.get_rect(center=(SCREEN_WIDTH // 2, 150))
                self.screen.blit(title_surf, title_rect)
                
                prompt_surf = self.font_main.render("이름을 입력하세요:", True, WHITE)
                self.screen.blit(prompt_surf, (SCREEN_WIDTH // 2 - 100, 210))
                
                # Input Box UI
                input_rect = pygame.Rect(SCREEN_WIDTH // 2 - 150, 250, 300, 40)
                pygame.draw.rect(self.screen, GRAY, input_rect, border_radius=5)
                pygame.draw.rect(self.screen, ACCENT, input_rect, 2, border_radius=5)
                
                name_surf = self.font_main.render(self.username + ("|" if (current_time // 500) % 2 == 0 else ""), True, WHITE)
                self.screen.blit(name_surf, (input_rect.x + 10, input_rect.y + 5))
                
                btn_start.draw(self.screen, self.font_main)

                # Ranking UI on Start Screen
                rank_title = self.font_main.render("TOP 3 RANKING", True, ACCENT)
                self.screen.blit(rank_title, (SCREEN_WIDTH // 2 - 80, 430))
                
                if not self.top_scores:
                    loading_text = self.font_small.render("Loading scores...", True, (150, 150, 150))
                    self.screen.blit(loading_text, (SCREEN_WIDTH // 2 - 60, 460))
                else:
                    for i, entry in enumerate(self.top_scores):
                        time_display = self.format_time_from_api(entry.get('finishTime', ''))
                        rank_text = self.font_small.render(f"{i+1}. {entry['name']} - {time_display}", True, WHITE)
                        self.screen.blit(rank_text, (SCREEN_WIDTH // 2 - 80, 460 + i * 25))
                
                self.draw_footer()

            elif self.game_state in ["PLAYING", "PAUSED"]:
                self.draw_grid()
                self.draw_sidebar()
                btn_pause.draw(self.screen, self.font_main)
                btn_restart.draw(self.screen, self.font_main)
                btn_quit.draw(self.screen, self.font_main)
                
                if self.game_state == "PAUSED":
                    overlay = pygame.Surface((SCREEN_WIDTH, SCREEN_HEIGHT), pygame.SRCALPHA)
                    overlay.fill((0, 0, 0, 150))
                    self.screen.blit(overlay, (0, 0))
                    pause_text = self.font_large.render("PAUSED", True, WHITE)
                    self.screen.blit(pause_text, (SCREEN_WIDTH // 2 - 100, SCREEN_HEIGHT // 2 - 50))
                    resume_hint = self.font_main.render("P키를 눌러 재개하세요", True, WHITE)
                    self.screen.blit(resume_hint, (SCREEN_WIDTH // 2 - 120, SCREEN_HEIGHT // 2 + 20))

            elif self.game_state == "GAME_OVER":
                self.screen.fill(BLACK)
                msg = self.font_large.render("GAME OVER", True, (231, 76, 60))
                self.screen.blit(msg, (SCREEN_WIDTH // 2 - 150, 200))
                
                score_msg = self.font_main.render(f"Final Score: {self.score}", True, WHITE)
                self.screen.blit(score_msg, (SCREEN_WIDTH // 2 - 80, 280))
                
                btn_finish_restart.draw(self.screen, self.font_main)

            elif self.game_state == "FINISHED":
                self.screen.fill(BLACK)
                msg = self.font_large.render("MISSION COMPLETE!", True, (46, 204, 113))
                self.screen.blit(msg, (SCREEN_WIDTH // 2 - 200, 150))
                
                time_msg = self.font_main.render(f"완료 시간: {self.format_time(self.elapsed_time)}", True, WHITE)
                self.screen.blit(time_msg, (SCREEN_WIDTH // 2 - 80, 250))
                
                score_msg = self.font_main.render(f"최종 점수: {self.score}", True, WHITE)
                self.screen.blit(score_msg, (SCREEN_WIDTH // 2 - 80, 290))
                
                # Ranking UI on Finish Screen
                rank_title = self.font_main.render("실시간 TOP 3", True, ACCENT)
                self.screen.blit(rank_title, (SCREEN_WIDTH // 2 - 60, 340))
                for i, entry in enumerate(self.top_scores):
                    time_display = self.format_time_from_api(entry.get('finishTime', ''))
                    rank_text = self.font_small.render(f"{i+1}위: {entry['name']} ({time_display})", True, WHITE)
                    self.screen.blit(rank_text, (SCREEN_WIDTH // 2 - 60, 375 + i * 25))

                btn_finish_restart.draw(self.screen, self.font_main)

            pygame.display.flip()
            self.clock.tick(60)

        pygame.quit()

if __name__ == "__main__":
    game = TetrisGame()
    game.run()
