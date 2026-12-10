package com.visionfit

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.Locale

class VisionFitVoiceModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext),
  LifecycleEventListener {

  companion object {
    const val NAME = "VisionFitVoice"
    private const val REQ_CODE_SPEECH = 9182
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private var speechRecognizer: SpeechRecognizer? = null
  private var isListening = false

  private var audioRecord: AudioRecord? = null
  private var recordThread: Thread? = null
  private var pcmBuffer: ByteArrayOutputStream? = null
  private var recordingStartMs: Long = 0L
  @Volatile private var isRecording = false
  @Volatile private var peakAmplitude = 0

  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private var ttsInitFailed = false
  private var pendingSpeak: Triple<String, String, String>? = null
  private var currentUtteranceId: String? = null

  private val audioManager: AudioManager? =
    reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private var audioFocusRequest: AudioFocusRequest? = null

  private val audioFocusListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
    when (focusChange) {
      AudioManager.AUDIOFOCUS_LOSS,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
        val activeId = currentUtteranceId
        stopSpeakingInternal(emitInterrupted = activeId != null, reason = "audio_focus_lost")
      }
    }
  }

  private val activityEventListener = object : BaseActivityEventListener() {
    override fun onActivityResult(
      activity: Activity,
      requestCode: Int,
      resultCode: Int,
      data: Intent?
    ) {
      if (requestCode != REQ_CODE_SPEECH) return
      isListening = false
      if (resultCode == Activity.RESULT_OK && data != null) {
        val matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
        val best = matches?.firstOrNull()?.trim().orEmpty()
        if (best.isNotEmpty()) {
          emitEvent("vfVoiceResult", Arguments.createMap().apply { putString("text", best) })
        } else {
          emitEvent("vfVoiceError", Arguments.createMap().apply {
            putString("code", "NO_MATCH")
            putString("message", "Không nhận diện được giọng nói. Bạn hãy thử nói lại rõ hơn nhé.")
          })
        }
      }
      emitEvent("vfVoiceEnd", null)
    }
  }

  init {
    reactContext.addLifecycleEventListener(this)
    reactContext.addActivityEventListener(activityEventListener)
  }

  override fun getName(): String = NAME

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for NativeEventEmitter
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for NativeEventEmitter
  }

  private fun emitEvent(eventName: String, params: WritableMap?) {
    if (!reactContext.hasActiveReactInstance()) return
    try {
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(eventName, params)
    } catch (_: Exception) {
    }
  }

  // ==================== AUDIO RECORDER (16kHz PCM WAV) FOR AI VIETNAMESE STT (US-056) ====================

  private fun buildWavBytes(pcm: ByteArray, sampleRate: Int = 16000, channels: Int = 1, bitsPerSample: Int = 16): ByteArray {
    val byteRate = sampleRate * channels * bitsPerSample / 8
    val blockAlign = channels * bitsPerSample / 8
    val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    header.put("RIFF".toByteArray(Charsets.US_ASCII))
    header.putInt(36 + pcm.size)
    header.put("WAVE".toByteArray(Charsets.US_ASCII))
    header.put("fmt ".toByteArray(Charsets.US_ASCII))
    header.putInt(16)
    header.putShort(1) // PCM
    header.putShort(channels.toShort())
    header.putInt(sampleRate)
    header.putInt(byteRate)
    header.putShort(blockAlign.toShort())
    header.putShort(bitsPerSample.toShort())
    header.put("data".toByteArray(Charsets.US_ASCII))
    header.putInt(pcm.size)
    val out = ByteArray(44 + pcm.size)
    System.arraycopy(header.array(), 0, out, 0, 44)
    System.arraycopy(pcm, 0, out, 44, pcm.size)
    return out
  }

  @ReactMethod
  fun startRecording(promise: Promise) {
    val hasPermission = ContextCompat.checkSelfPermission(
      reactContext,
      Manifest.permission.RECORD_AUDIO
    ) == PackageManager.PERMISSION_GRANTED
    if (!hasPermission) {
      promise.reject("E_PERMISSION_DENIED", "Chưa được cấp quyền Microphone (RECORD_AUDIO).")
      return
    }

    mainHandler.post {
      try {
        stopSpeakingInternal(emitInterrupted = false, reason = "recording_started")
        releaseRecorderLocked(deleteFile = true)

        val sampleRate = 16000
        val minBuf = AudioRecord.getMinBufferSize(
          sampleRate,
          AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(4096)

        val recorder = AudioRecord(
          MediaRecorder.AudioSource.VOICE_RECOGNITION,
          sampleRate,
          AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_16BIT,
          minBuf * 2
        )
        if (recorder.state != AudioRecord.STATE_INITIALIZED) {
          recorder.release()
          promise.reject("E_RECORD_INIT", "Không thể khởi tạo thiết bị ghi âm micro.")
          return@post
        }

        val baos = ByteArrayOutputStream()
        pcmBuffer = baos
        audioRecord = recorder
        peakAmplitude = 0
        recordingStartMs = System.currentTimeMillis()
        isRecording = true
        recorder.startRecording()

        val readBuf = ShortArray(minBuf / 2)
        val byteChunk = ByteArray(readBuf.size * 2)
        val thread = Thread {
          while (isRecording) {
            val readCount = try {
              recorder.read(readBuf, 0, readBuf.size)
            } catch (_: Exception) {
              -1
            }
            if (readCount > 0) {
              var localPeak = 0
              var bIdx = 0
              for (i in 0 until readCount) {
                val s = readBuf[i].toInt()
                val a = abs(s)
                if (a > localPeak) localPeak = a
                byteChunk[bIdx++] = (s and 0xFF).toByte()
                byteChunk[bIdx++] = ((s shr 8) and 0xFF).toByte()
              }
              if (localPeak > peakAmplitude) {
                peakAmplitude = localPeak
              }
              synchronized(baos) {
                if (baos.size() < 2_500_000) {
                  baos.write(byteChunk, 0, readCount * 2)
                }
              }
            } else if (readCount < 0) {
              break
            }
          }
        }
        recordThread = thread
        thread.start()
        promise.resolve(true)
      } catch (e: Exception) {
        releaseRecorderLocked(deleteFile = true)
        promise.reject("E_RECORD_START", e.message ?: "Không thể bật micro để ghi âm.")
      }
    }
  }

  @ReactMethod
  fun stopRecording(promise: Promise) {
    mainHandler.post {
      if (!isRecording && audioRecord == null) {
        promise.resolve(null)
        return@post
      }

      val durationMs = (System.currentTimeMillis() - recordingStartMs).coerceAtLeast(0L)
      val peak = peakAmplitude
      val baos = pcmBuffer
      isRecording = false

      try {
        audioRecord?.stop()
      } catch (_: Exception) {
      }
      try {
        recordThread?.join(500)
      } catch (_: Exception) {
      }
      try {
        audioRecord?.release()
      } catch (_: Exception) {
      }
      audioRecord = null
      recordThread = null
      pcmBuffer = null

      val pcmBytes = if (baos != null) synchronized(baos) { baos.toByteArray() } else ByteArray(0)
      if (pcmBytes.size < 3200) {
        promise.reject("E_RECORD_SHORT", "Đoạn ghi âm quá ngắn. Bạn hãy nói ít nhất 1 giây rồi bấm dừng nhé.")
        return@post
      }

      val wavBytes = buildWavBytes(pcmBytes, sampleRate = 16000)
      val b64 = Base64.encodeToString(wavBytes, Base64.NO_WRAP)

      val result = Arguments.createMap().apply {
        putString("base64", b64)
        putString("mimeType", "audio/wav")
        putDouble("durationMs", durationMs.toDouble())
        putInt("peakAmplitude", peak)
      }
      promise.resolve(result)
    }
  }

  @ReactMethod
  fun cancelRecording(promise: Promise) {
    mainHandler.post {
      releaseRecorderLocked(deleteFile = true)
      promise.resolve(true)
    }
  }

  private fun releaseRecorderLocked(deleteFile: Boolean) {
    isRecording = false
    try {
      audioRecord?.stop()
    } catch (_: Exception) {
    }
    try {
      recordThread?.join(300)
    } catch (_: Exception) {
    }
    try {
      audioRecord?.release()
    } catch (_: Exception) {
    }
    audioRecord = null
    recordThread = null
    if (deleteFile) {
      pcmBuffer = null
    }
  }

  // ==================== SPEECH-TO-TEXT (US-056) ====================

  @ReactMethod
  fun isSpeechAvailable(promise: Promise) {
    mainHandler.post {
      try {
        val direct = SpeechRecognizer.isRecognitionAvailable(reactContext)
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        val resolveInfo = reactContext.packageManager.resolveActivity(intent, 0)
        promise.resolve(direct || resolveInfo != null)
      } catch (_: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun startListening(locale: String?, promise: Promise) {
    val hasPermission = ContextCompat.checkSelfPermission(
      reactContext,
      Manifest.permission.RECORD_AUDIO
    ) == PackageManager.PERMISSION_GRANTED
    if (!hasPermission) {
      promise.reject("E_PERMISSION_DENIED", "Chưa được cấp quyền Microphone (RECORD_AUDIO).")
      return
    }

    val targetLocale = if (locale.isNullOrBlank()) "vi-VN" else locale

    mainHandler.post {
      try {
        // Stop any active TTS playback before recording voice input
        stopSpeakingInternal(emitInterrupted = false, reason = "mic_started")

        if (SpeechRecognizer.isRecognitionAvailable(reactContext)) {
          destroyRecognizerLocked()
          val recognizer = SpeechRecognizer.createSpeechRecognizer(reactContext)
          speechRecognizer = recognizer
          recognizer.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
              isListening = true
              emitEvent("vfVoiceStart", null)
            }

            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}

            override fun onEndOfSpeech() {
              isListening = false
            }

            override fun onError(error: Int) {
              isListening = false
              val (code, msg) = mapSpeechError(error)
              emitEvent("vfVoiceError", Arguments.createMap().apply {
                putString("code", code)
                putString("message", msg)
              })
              emitEvent("vfVoiceEnd", null)
            }

            override fun onResults(results: Bundle?) {
              isListening = false
              val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
              val best = matches?.firstOrNull()?.trim().orEmpty()
              if (best.isNotEmpty()) {
                emitEvent("vfVoiceResult", Arguments.createMap().apply { putString("text", best) })
              } else {
                emitEvent("vfVoiceError", Arguments.createMap().apply {
                  putString("code", "NO_MATCH")
                  putString("message", "Không nghe rõ giọng nói. Bạn thử nói lại nhé.")
                })
              }
              emitEvent("vfVoiceEnd", null)
            }

            override fun onPartialResults(partialResults: Bundle?) {
              val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
              val partial = matches?.firstOrNull()?.trim().orEmpty()
              if (partial.isNotEmpty()) {
                emitEvent("vfVoicePartial", Arguments.createMap().apply { putString("text", partial) })
              }
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
          })

          val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, targetLocale)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, targetLocale)
            putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, targetLocale)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
          }

          isListening = true
          recognizer.startListening(intent)
          promise.resolve(true)
          return@post
        }

        // Fallback to Android system speech recognition activity if direct service is unavailable
        val activity = reactContext.currentActivity
        val fallbackIntent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, targetLocale)
          putExtra(RecognizerIntent.EXTRA_PROMPT, "Nói câu hỏi của bạn bằng tiếng Việt...")
        }
        if (activity != null && fallbackIntent.resolveActivity(reactContext.packageManager) != null) {
          isListening = true
          emitEvent("vfVoiceStart", null)
          activity.startActivityForResult(fallbackIntent, REQ_CODE_SPEECH)
          promise.resolve(true)
          return@post
        }

        promise.reject(
          "E_STT_UNAVAILABLE",
          "Thiết bị chưa cài dịch vụ nhận diện giọng nói (Google Speech Services). Bạn vẫn có thể nhập văn bản bình thường."
        )
      } catch (e: Exception) {
        isListening = false
        promise.reject("E_STT_START", e.message ?: "Không thể khởi động nhận diện giọng nói.")
      }
    }
  }

  @ReactMethod
  fun stopListening(promise: Promise) {
    mainHandler.post {
      try {
        speechRecognizer?.stopListening()
        isListening = false
        emitEvent("vfVoiceEnd", null)
        promise.resolve(true)
      } catch (e: Exception) {
        isListening = false
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun cancelListening(promise: Promise) {
    mainHandler.post {
      try {
        destroyRecognizerLocked()
        isListening = false
        emitEvent("vfVoiceEnd", null)
        promise.resolve(true)
      } catch (_: Exception) {
        isListening = false
        promise.resolve(false)
      }
    }
  }

  private fun destroyRecognizerLocked() {
    try {
      speechRecognizer?.cancel()
      speechRecognizer?.destroy()
    } catch (_: Exception) {
    }
    speechRecognizer = null
  }

  private fun mapSpeechError(error: Int): Pair<String, String> = when (error) {
    SpeechRecognizer.ERROR_AUDIO -> "AUDIO" to "Lỗi thu âm từ micro. Hãy thử lại."
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "PERMISSION" to "Chưa có quyền sử dụng Microphone."
    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
      "NETWORK" to "Cần kết nối mạng ổn định để nhận diện giọng nói."
    SpeechRecognizer.ERROR_NO_MATCH -> "NO_MATCH" to "Không nhận diện được câu nói. Bạn hãy thử nói lại rõ hơn nhé."
    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "TIMEOUT" to "Không nghe thấy giọng nói nào. Bạn hãy bấm micro và thử lại."
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "BUSY" to "Hệ thống nhận diện giọng nói đang bận, thử lại sau giây lát."
    else -> "ERROR_$error" to "Không thể nhận diện giọng nói lúc này. Bạn có thể tiếp tục nhập chữ."
  }

  // ==================== TEXT-TO-SPEECH (US-057) ====================

  private fun ensureTtsInitialized(onReady: (Boolean) -> Unit) {
    if (ttsReady && tts != null) {
      onReady(true)
      return
    }
    if (ttsInitFailed) {
      onReady(false)
      return
    }
    try {
      tts = TextToSpeech(reactContext) { status ->
        if (status == TextToSpeech.SUCCESS) {
          ttsReady = true
          ttsInitFailed = false
          tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
              emitEvent("vfTtsStart", Arguments.createMap().apply {
                putString("utteranceId", utteranceId ?: "")
              })
            }

            override fun onDone(utteranceId: String?) {
              if (currentUtteranceId == utteranceId) {
                currentUtteranceId = null
                abandonAudioFocus()
              }
              emitEvent("vfTtsDone", Arguments.createMap().apply {
                putString("utteranceId", utteranceId ?: "")
              })
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
              if (currentUtteranceId == utteranceId) {
                currentUtteranceId = null
                abandonAudioFocus()
              }
              emitEvent("vfTtsError", Arguments.createMap().apply {
                putString("utteranceId", utteranceId ?: "")
                putString("message", "Không thể phát giọng nói lúc này.")
              })
            }

            override fun onError(utteranceId: String?, errorCode: Int) {
              if (currentUtteranceId == utteranceId) {
                currentUtteranceId = null
                abandonAudioFocus()
              }
              emitEvent("vfTtsError", Arguments.createMap().apply {
                putString("utteranceId", utteranceId ?: "")
                putString("message", "Lỗi phát âm thanh TTS (mã $errorCode).")
              })
            }

            override fun onStop(utteranceId: String?, interrupted: Boolean) {
              if (currentUtteranceId == utteranceId) {
                currentUtteranceId = null
                abandonAudioFocus()
              }
              emitEvent("vfTtsStopped", Arguments.createMap().apply {
                putString("utteranceId", utteranceId ?: "")
                putBoolean("interrupted", interrupted)
              })
            }
          })

          val pending = pendingSpeak
          pendingSpeak = null
          if (pending != null) {
            speakNow(pending.first, pending.second, pending.third)
          }
          onReady(true)
        } else {
          ttsReady = false
          ttsInitFailed = true
          pendingSpeak = null
          onReady(false)
        }
      }
    } catch (_: Exception) {
      ttsReady = false
      ttsInitFailed = true
      pendingSpeak = null
      onReady(false)
    }
  }

  private fun requestAudioFocus(): Boolean {
    val am = audioManager ?: return true
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val attrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ASSISTANT)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
        val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
          .setAudioAttributes(attrs)
          .setOnAudioFocusChangeListener(audioFocusListener, mainHandler)
          .build()
        audioFocusRequest = req
        am.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
      } else {
        @Suppress("DEPRECATION")
        am.requestAudioFocus(
          audioFocusListener,
          AudioManager.STREAM_MUSIC,
          AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
        ) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
      }
    } catch (_: Exception) {
      true
    }
  }

  private fun abandonAudioFocus() {
    val am = audioManager ?: return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        audioFocusRequest?.let { am.abandonAudioFocusRequest(it) }
        audioFocusRequest = null
      } else {
        @Suppress("DEPRECATION")
        am.abandonAudioFocus(audioFocusListener)
      }
    } catch (_: Exception) {
    }
  }

  private fun speakNow(text: String, localeTag: String, utteranceId: String): Boolean {
    val engine = tts ?: return false
    try {
      val locale = Locale.forLanguageTag(localeTag.replace('_', '-'))
      val langResult = engine.setLanguage(locale)
      if (langResult == TextToSpeech.LANG_MISSING_DATA || langResult == TextToSpeech.LANG_NOT_SUPPORTED) {
        // Fallback to Vietnamese base or device default so TTS never silently crashes
        val viRes = engine.setLanguage(Locale("vi", "VN"))
        if (viRes == TextToSpeech.LANG_MISSING_DATA || viRes == TextToSpeech.LANG_NOT_SUPPORTED) {
          engine.setLanguage(Locale.getDefault())
        }
      }
      engine.setSpeechRate(1.02f)
      engine.setPitch(1.0f)

      if (!requestAudioFocus()) {
        emitEvent("vfTtsInterrupted", Arguments.createMap().apply {
          putString("utteranceId", utteranceId)
          putString("reason", "audio_focus_denied")
        })
        return false
      }

      currentUtteranceId = utteranceId
      val maxLen = TextToSpeech.getMaxSpeechInputLength().coerceAtMost(3500)
      val safeText = if (text.length > maxLen) text.substring(0, maxLen) else text
      val res = engine.speak(safeText, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
      return res == TextToSpeech.SUCCESS
    } catch (_: Exception) {
      currentUtteranceId = null
      abandonAudioFocus()
      return false
    }
  }

  @ReactMethod
  fun speak(text: String, locale: String?, utteranceId: String?, promise: Promise) {
    val clean = text.trim()
    if (clean.isEmpty()) {
      promise.resolve(false)
      return
    }
    val targetLocale = if (locale.isNullOrBlank()) "vi-VN" else locale
    val uid = if (utteranceId.isNullOrBlank()) "vf_tts_${System.currentTimeMillis()}" else utteranceId

    mainHandler.post {
      if (ttsReady && tts != null) {
        val ok = speakNow(clean, targetLocale, uid)
        if (ok) promise.resolve(true)
        else promise.reject("E_TTS_SPEAK", "Không thể phát giọng nói tiếng Việt lúc này.")
      } else {
        ttsInitFailed = false
        pendingSpeak = Triple(clean, targetLocale, uid)
        ensureTtsInitialized { ready ->
          if (ready) {
            promise.resolve(true)
          } else {
            promise.reject("E_TTS_UNAVAILABLE", "Thiết bị chưa hỗ trợ dịch vụ đọc giọng nói (TTS).")
          }
        }
      }
    }
  }

  @ReactMethod
  fun stopSpeaking(promise: Promise) {
    mainHandler.post {
      stopSpeakingInternal(emitInterrupted = false, reason = "user_stopped")
      promise.resolve(true)
    }
  }

  private fun stopSpeakingInternal(emitInterrupted: Boolean, reason: String) {
    val prevId = currentUtteranceId
    pendingSpeak = null
    currentUtteranceId = null
    try {
      tts?.stop()
    } catch (_: Exception) {
    }
    abandonAudioFocus()
    if (prevId != null) {
      if (emitInterrupted) {
        emitEvent("vfTtsInterrupted", Arguments.createMap().apply {
          putString("utteranceId", prevId)
          putString("reason", reason)
        })
      } else {
        emitEvent("vfTtsStopped", Arguments.createMap().apply {
          putString("utteranceId", prevId)
          putBoolean("interrupted", false)
        })
      }
    }
  }

  // ==================== LIFECYCLE CLEANUP (TC_MV_18) ====================

  override fun onHostResume() {}

  override fun onHostPause() {
    // Stop TTS, audio recording & mic immediately when app loses foreground / incoming call / screen blur
    mainHandler.post {
      stopSpeakingInternal(emitInterrupted = currentUtteranceId != null, reason = "host_pause")
      releaseRecorderLocked(deleteFile = true)
      if (isListening) {
        destroyRecognizerLocked()
        isListening = false
        emitEvent("vfVoiceEnd", null)
      }
    }
  }

  override fun onHostDestroy() {
    mainHandler.post {
      stopSpeakingInternal(emitInterrupted = false, reason = "host_destroy")
      releaseRecorderLocked(deleteFile = true)
      destroyRecognizerLocked()
      try {
        tts?.shutdown()
      } catch (_: Exception) {
      }
      tts = null
      ttsReady = false
    }
  }

  override fun invalidate() {
    super.invalidate()
    reactContext.removeLifecycleEventListener(this)
    reactContext.removeActivityEventListener(activityEventListener)
    onHostDestroy()
  }
}
