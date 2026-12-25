package app.hishab.nativeapp

import android.content.Context
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import app.hishab.core.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.Closeable
import java.io.File
import java.nio.LongBuffer
import kotlin.math.exp

/** No network path exists: model, vocabulary, normalizer and weights are APK assets. */
class NativeModels(private val context: Context) : Closeable {
    val small by lazy { SmallIntentModel(context.assets.open("model/intent-model.json").bufferedReader().use { it.readText() }) }
    private val tokenizer by lazy {
        BigTokenizer(ledgerJson.decodeFromString<List<String>>(context.assets.open("model/vocab.json").bufferedReader().use { it.readText() }), context.assets.open("model/normalizer.json").bufferedReader().use { it.readText() })
    }
    private val environment by lazy { OrtEnvironment.getEnvironment() }
    private var session: OrtSession? = null
    @Volatile var status: String = ""; private set
    @Volatile var lastInferenceMs: Long? = null; private set
    @Synchronized fun big(text: String): IntentGuess {
        status = "বড় মডেল তৈরি হচ্ছে..."
        if (session == null) {
            val model = File(context.noBackupFilesDir, "model_int8.onnx")
            if (!model.exists() || model.length() != context.assets.openFd("model/model_int8.onnx").use { it.length }) {
                val temp = File(model.parentFile, "model.tmp")
                context.assets.open("model/model_int8.onnx").use { source -> temp.outputStream().use { source.copyTo(it) } }
                check(temp.renameTo(model)) { "মডেল প্রস্তুত করা যায়নি" }
            }
            OrtSession.SessionOptions().use { options ->
                options.setIntraOpNumThreads(2); options.setInterOpNumThreads(1)
                options.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
                session = environment.createSession(model.absolutePath, options)
            }
        }
        val ids = tokenizer.encode(text); val shape = longArrayOf(1, ids.size.toLong()); val start = System.nanoTime()
        OnnxTensor.createTensor(environment, LongBuffer.wrap(ids), shape).use { input ->
            OnnxTensor.createTensor(environment, LongBuffer.wrap(LongArray(ids.size) { 1L }), shape).use { mask ->
                session!!.run(mapOf("input_ids" to input, "attention_mask" to mask)).use { result ->
                    @Suppress("UNCHECKED_CAST") val logits = (result.get("logits").get().value as Array<FloatArray>)[0].map { it.toDouble() }
                    check(logits.size == Munshi.labels.size) { "মডেলের label সংখ্যা মেলেনি" }
                    lastInferenceMs = (System.nanoTime() - start) / 1_000_000; status = "বড় মডেল প্রস্তুত, সম্পূর্ণ অফলাইন"
                    return SmallIntentModel.guess(logits, Munshi.labels)
                }
            }
        }
    }
    suspend fun converse(text: String, ledger: Ledger, state: DialogueState, today: String): Turn = withContext(Dispatchers.Default) {
        val first = Munshi.converse(text, ledger, state, today, small)
        val reply = first.reply
        if (reply.confidence != null && reply.confidence!! < 0.5 && reply.intent != null && reply.drafts.size <= 1) {
            try {
                val big = big(first.said); val ensemble = SmallIntentModel.ensemble(small.classify(first.said), big.probs, small.labels)
                Munshi.converse(text, ledger, state, today, small, ensemble)
            } catch (e: Exception) { status = "বড় মডেল চালু হয়নি: ${e.message}"; first }
        } else first
    }
    override fun close() { synchronized(this) { session?.close(); session = null } }
}