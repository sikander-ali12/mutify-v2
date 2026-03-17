const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Path to main.py - check backend directory (correct location)
const projectRoot = path.join(__dirname, '..', '..');
const backendPath = path.join(projectRoot, 'backend');
const modelsPath = path.join(__dirname, '..', 'app', 'models');
const aiModelsPath = path.join(__dirname, '..', 'app', 'ai-models');

// Determine which directory exists (prioritize backend/)
let apiDir = backendPath;
if (!fs.existsSync(path.join(backendPath, 'main.py'))) {
  if (fs.existsSync(path.join(modelsPath, 'main.py'))) {
    apiDir = modelsPath;
  } else if (fs.existsSync(path.join(aiModelsPath, 'main.py'))) {
    apiDir = aiModelsPath;
  } else {
    apiDir = backendPath; // Default to backend even if not found
  }
}

const apiPath = path.join(apiDir, 'main.py');

// Find Python executable - prioritize venv Python
const venvPath = path.join(backendPath, 'venv');
const isWindows = process.platform === 'win32';
let pythonCmd;

// Try to find venv Python
if (isWindows) {
  const venvPython = path.join(venvPath, 'Scripts', 'python.exe');
  if (fs.existsSync(venvPython)) {
    pythonCmd = venvPython;
    console.log(`✅ Found venv Python: ${pythonCmd}`);
  } else {
    pythonCmd = 'python';
    console.warn(`⚠️  Venv Python not found at ${venvPython}`);
    console.warn(`⚠️  Using system Python. Make sure venv is activated or install uvicorn globally.`);
  }
} else {
  const venvPython = path.join(venvPath, 'bin', 'python');
  if (fs.existsSync(venvPython)) {
    pythonCmd = venvPython;
    console.log(`✅ Found venv Python: ${pythonCmd}`);
  } else {
    pythonCmd = 'python3';
    console.warn(`⚠️  Venv Python not found at ${venvPython}`);
    console.warn(`⚠️  Using system Python. Make sure venv is activated or install uvicorn globally.`);
  }
}

console.log('🚀 Starting FastAPI server...');
console.log(`📁 API Path: ${apiPath}`);
console.log(`🐍 Python: ${pythonCmd}`);

// Kill any existing process on port 8000 before starting
const { execSync } = require('child_process');
try {
  if (process.platform === 'win32') {
    execSync('for /f "tokens=5" %a in (\'netstat -aon ^| findstr :8000\') do taskkill /F /PID %a', { stdio: 'ignore', shell: true });
  } else {
    execSync('lsof -ti:8000 | xargs kill -9', { stdio: 'ignore' });
  }
  console.log('🔄 Killed existing process on port 8000');
} catch {
  // No process on port 8000 — that's fine
}

// Start the FastAPI server
const apiProcess = spawn(pythonCmd, ['-m', 'uvicorn', 'main:app', '--reload', '--host', '0.0.0.0', '--port', '8000'], {
  cwd: apiDir,
  stdio: 'inherit',
  shell: process.platform === 'win32'
});

apiProcess.on('error', (error) => {
  console.error('❌ Failed to start FastAPI server:', error.message);
  console.error('\n💡 Make sure Python and uvicorn are installed:');
  console.error('   pip install -r requirements.txt');
  process.exit(1);
});

apiProcess.on('exit', (code) => {
  if (code !== 0 && code !== null) {
    console.error(`\n❌ FastAPI server exited with code ${code}`);
    process.exit(code);
  }
});

// Handle process termination
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down FastAPI server...');
  apiProcess.kill();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n🛑 Shutting down FastAPI server...');
  apiProcess.kill();
  process.exit(0);
});

