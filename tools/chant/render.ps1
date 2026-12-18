param([string]$Dir)
# Heami 한국어 음성으로 구호를 음높이·속도를 바꿔 여러 벌 녹음 (22.05kHz 16bit mono WAV)
Add-Type -AssemblyName System.Speech
$texts = Get-Content -Raw -Encoding UTF8 (Join-Path $Dir 'texts.json') | ConvertFrom-Json
$raw = Join-Path $Dir 'raw'
New-Item -ItemType Directory -Force $raw | Out-Null
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$variants = @(
  @('-30%', '+22%'), @('-20%', '+30%'), @('-10%', '+26%'), @('+1%', '+34%'),
  @('+10%', '+20%'), @('+20%', '+28%'), @('-25%', '+36%'), @('+5%', '+18%')
)
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Heami Desktop')
foreach ($t in $texts) {
  $i = 0
  foreach ($v in $variants) {
    $out = Join-Path $raw ("{0}_{1}.wav" -f $t.key, $i)
    $s.SetOutputToWaveFile($out, $fmt)
    $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ko-KR'><prosody pitch='$($v[0])' rate='$($v[1])' volume='x-loud'>$($t.text)</prosody></speak>"
    $s.SpeakSsml($ssml)
    $i++
  }
}
$s.SetOutputToNull()
$s.Dispose()
(Get-ChildItem $raw).Count
