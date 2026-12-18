param([string]$Dir)
# Heami 한국어 음성으로 구호를 음높이·속도를 바꿔 여러 벌 녹음 (22.05kHz 16bit mono WAV)
Add-Type -AssemblyName System.Speech
$texts = Get-Content -Raw -Encoding UTF8 (Join-Path $Dir 'texts.json') | ConvertFrom-Json
$raw = Join-Path $Dir 'raw'
New-Item -ItemType Directory -Force $raw | Out-Null
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$variants = @(
  @('-30%', '+56%'), @('-20%', '+56%'), @('-10%', '+56%'), @('+1%', '+56%'),
  @('+10%', '+56%'), @('+20%', '+56%'), @('-25%', '+56%'), @('+5%', '+56%')
)
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Heami Desktop')
foreach ($t in $texts) {
  if (-not $t.text) { continue }  # 목소리 없는 항목 (박수만)
  $i = 0
  foreach ($v in $variants) {
    $out = Join-Path $raw ("{0}_{1}.wav" -f $t.key, $i)
    if (Test-Path $out) { $i++; continue }  # 이미 녹음한 건 건너뜀
    $s.SetOutputToWaveFile($out, $fmt)
    $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ko-KR'><prosody pitch='$($v[0])' rate='$($v[1])' volume='x-loud'>$($t.text)</prosody></speak>"
    $s.SpeakSsml($ssml)
    $i++
  }
}
# 선창(또렷하게 들릴 목소리)용: 조금 느리고 음높이 그대로
foreach ($t in $texts) {
  if (-not $t.text) { continue }
  $out = Join-Path $raw ("{0}_lead.wav" -f $t.key)
  if (Test-Path $out) { continue }
  $s.SetOutputToWaveFile($out, $fmt)
  $s.SpeakSsml("<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ko-KR'><prosody pitch='+0%' rate='+22%' volume='x-loud'>$($t.text)</prosody></speak>")
}
$s.SetOutputToNull()
$s.Dispose()
(Get-ChildItem $raw).Count
