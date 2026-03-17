# Mutify - YouTube to Audio Converter

A full-stack application that combines a YouTube-like interface with audio conversion capabilities.

## Features

- 🎥 **YouTube-like Interface**: Browse and watch YouTube videos with a beautiful, responsive UI
- 🎵 **Audio Conversion**: Convert YouTube videos to MP3 audio files
- 🎤 **Vocal Isolation**: Extract only vocals from videos (removes instruments)
- 🚀 **Full-Stack**: Next.js frontend + FastAPI backend

## Prerequisites

- **Node.js** 18+ and npm
- **Python** 3.8+
- **FFmpeg** (required for audio conversion)

### Installing FFmpeg

**Windows:**
```bash
# Using Chocolatey
choco install ffmpeg

# Or download from https://ffmpeg.org/download.html and add to PATH
```

**macOS:**
```bash
brew install ffmpeg
```

**Linux:**
```bash
sudo apt update && sudo apt install ffmpeg
```

## Installation

1. Clone the repository:
```bash
git clone <your-repo-url>
cd mutify
```

2. Install Node.js dependencies:
```bash
npm install
```

3. Create a Python virtual environment (recommended):
```bash
python -m venv venv

# Windows
venv\Scripts\activate

# macOS/Linux
source venv/bin/activate
```

4. Install Python dependencies:
```bash
pip install -r requirements.txt
```

## Running the Application

### Development Mode (Both Servers)

Run both Next.js and FastAPI servers simultaneously:

```bash
npm run dev
```

This will start:
- **Next.js Frontend**: http://localhost:3000
- **FastAPI Backend**: http://localhost:8000
- **API Documentation**: http://localhost:8000/docs

### Running Servers Separately

**Next.js only:**
```bash
npm run dev:next
```

**FastAPI only:**
```bash
npm run dev:api
```

Or manually:
```bash
# Terminal 1 - Next.js
npm run dev:next

# Terminal 2 - FastAPI
cd app/models
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

## API Endpoints

### `GET /`
Health check endpoint.

### `POST /convert`
Convert a YouTube video to MP3 audio.

**Request Body:**
```json
{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID",
  "extract_vocals": false
}
```

**Response:** Downloads the MP3 audio file.

### `POST /extract-vocals`
Extract only vocals from a YouTube video (removes instruments).

**Request Body:**
```json
{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID"
}
```

**Response:** Downloads the vocals-only MP3 file.

## Example Usage

### Using curl:
```bash
# Convert to MP3
curl -X POST "http://localhost:8000/convert" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}' \
  --output audio.mp3

# Extract vocals only
curl -X POST "http://localhost:8000/extract-vocals" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}' \
  --output vocals.mp3
```

### Using JavaScript/TypeScript:
```typescript
const response = await fetch('http://localhost:8000/convert', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    url: 'https://www.youtube.com/watch?v=VIDEO_ID',
    extract_vocals: false
  })
});

const blob = await response.blob();
const url = window.URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = 'audio.mp3';
a.click();
```

## Project Structure

```
mutify/
├── app/
│   ├── components/          # React components
│   ├── models/              # FastAPI backend
│   │   └── main.py         # API server
│   ├── page.tsx            # Main page
│   └── layout.tsx           # App layout
├── scripts/
│   └── start-api.js        # API startup script
├── requirements.txt         # Python dependencies
├── package.json            # Node.js dependencies
└── README.md
```

## Development

- Frontend: Next.js 16 with TypeScript and Tailwind CSS
- Backend: FastAPI with Python
- Audio Processing: yt-dlp, FFmpeg, Demucs

## License

MIT
