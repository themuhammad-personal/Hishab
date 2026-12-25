package app.hishab.core

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.LongBuffer
import java.text.Normalizer

/** WordPiece tokenizer, ported from the web's big-tokenizer.ts (same ids for the same text). */
class Tokenizer(vocabJson: String) {
    private val vocab: Map<String, Int> = (Json.parse(vocabJson) as List<*>).withIndex().associate { (i, t) -> t as String to i }
    private val data = Json.parse(Tokenizer::class.java.getResourceAsStream("/tokenizer.json")!!.readBytes().toString(Charsets.UTF_8)) as Map<*, *>
    private val charMap = data["charMap"] as Map<*, *>
    private val doubleQuotes = (data["doubleQuotes"] as List<*>).joinToString("") { it as String }
    private val singleQuotes = (data["singleQuotes"] as List<*>).joinToString("") { it as String }
    private val pairs = (data["unicodePairs"] as List<*>).map { val x = it as List<*>; x[0] as String to x[1] as String }
    private val lookup = pairs.toMap()
    private val unicodeRe = Regex(pairs.joinToString("|") { it.first })
    private val special = listOf("[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]")

    private fun codePoints(s: String) = s.codePoints().toArray().map { String(Character.toChars(it)) }

    private fun normalize(input: String): String {
        var t = Normalizer.normalize(input, Normalizer.Form.NFC)
        t = buildString { for (c in t) append(if (c in doubleQuotes) '"' else if (c in singleQuotes) '\'' else c) }
        t = codePoints(t).joinToString("") { charMap[it] as String? ?: it }
        t = unicodeRe.replace(t) { m -> lookup[m.value] ?: ((m.groups.takeIf { it.size > 1 }?.get(1)?.value ?: "") + "\u09cc") }
        return Normalizer.normalize(t, Normalizer.Form.NFKC).replace(Regex("[\\s\\u00a0\\u2028\\u2029]+"), " ")
    }

    private fun isSpace(cp: Int) = cp == 32 || cp == 9 || cp == 10 || cp == 13 || Character.getType(cp) == Character.SPACE_SEPARATOR.toInt()
    private fun isControl(cp: Int): Boolean {
        if (cp == 9 || cp == 10 || cp == 13) return false
        return Character.getType(cp).toByte().let { it == Character.CONTROL || it == Character.FORMAT || it == Character.PRIVATE_USE || it == Character.SURROGATE }
    }
    private fun isPunct(cp: Int): Boolean {
        if (cp in 33..47 || cp in 58..64 || cp in 91..96 || cp in 123..126) return true
        return Character.getType(cp).toByte().let {
            it == Character.CONNECTOR_PUNCTUATION || it == Character.DASH_PUNCTUATION || it == Character.START_PUNCTUATION || it == Character.END_PUNCTUATION ||
                it == Character.INITIAL_QUOTE_PUNCTUATION || it == Character.FINAL_QUOTE_PUNCTUATION || it == Character.OTHER_PUNCTUATION
        }
    }

    private fun wordPiece(word: String): List<Int> {
        val unk = vocab.getValue("[UNK]")
        val chars = codePoints(word)
        if (chars.size > 100) return listOf(unk)
        val ids = ArrayList<Int>()
        var start = 0
        while (start < chars.size) {
            var end = chars.size
            var found: Int? = null
            while (start < end) {
                val sub = (if (start > 0) "##" else "") + chars.subList(start, end).joinToString("")
                found = vocab[sub]
                if (found != null) break
                end--
            }
            ids.add(found ?: return listOf(unk))
            start = end
        }
        return ids
    }

    fun encode(text: String): IntArray {
        val clean = buildString {
            for (ch in codePoints(normalize(text))) {
                val cp = ch.codePointAt(0)
                if (cp == 0 || cp == 0xfffd || isControl(cp)) continue
                append(if (isSpace(cp)) " " else ch)
            }
        }
        var pieces = listOf(clean)
        for (sp in special) pieces = pieces.flatMap { piece ->
            if (piece in special) listOf(piece) else piece.split(sp).let { parts -> parts.flatMapIndexed { i, s -> listOfNotNull(s.ifEmpty { null }, if (i < parts.size - 1) sp else null) } }
        }
        val ids = arrayListOf(vocab.getValue("[CLS]"))
        for (piece in pieces) {
            if (piece in special) { ids.add(vocab.getValue(piece)); continue }
            var cur = StringBuilder()
            fun flush() { if (cur.isNotEmpty()) ids.addAll(wordPiece(cur.toString())); cur = StringBuilder() }
            for (ch in codePoints(piece)) {
                val cp = ch.codePointAt(0)
                if (isSpace(cp)) flush() else if (isPunct(cp)) { flush(); ids.addAll(wordPiece(ch)) } else cur.append(ch)
            }
            flush()
        }
        ids.add(vocab.getValue("[SEP]"))
        return (if (ids.size > 64) ids.take(63) + vocab.getValue("[SEP]") else ids).toIntArray()
    }
}

/** The web's large intent model (public/model/model_int8.onnx), run by ONNX Runtime. */
class BigModel(model: ByteArray, vocabJson: String) : AutoCloseable {
    val tokenizer = Tokenizer(vocabJson)
    private val env = OrtEnvironment.getEnvironment()
    private val session: OrtSession = env.createSession(model, OrtSession.SessionOptions())

    fun logits(text: String): FloatArray {
        val ids = tokenizer.encode(text)
        val shape = longArrayOf(1, ids.size.toLong())
        OnnxTensor.createTensor(env, LongBuffer.wrap(LongArray(ids.size) { ids[it].toLong() }), shape).use { input ->
            OnnxTensor.createTensor(env, LongBuffer.wrap(LongArray(ids.size) { 1L }), shape).use { mask ->
                session.run(mapOf("input_ids" to input, "attention_mask" to mask)).use { out ->
                    @Suppress("UNCHECKED_CAST")
                    return (out.get("logits").get().value as Array<FloatArray>)[0]
                }
            }
        }
    }

    /** Intent and its probability. */
    fun guess(text: String): Pair<String, Double> {
        val x = logits(text)
        val max = x.max()
        val e = x.map { Math.exp((it - max).toDouble()) }
        val best = e.indices.maxBy { e[it] }
        return LABELS[best] to e[best] / e.sum()
    }

    override fun close() = session.close()

    companion object {
        val LABELS = ("add_due add_expense add_income add_shopping app_chat category_manage chat_bye chat_complaint chat_datetime chat_factoid " +
            "chat_greet chat_joke chat_maths chat_mood chat_oos chat_praise chat_smalltalk chat_thanks delete_tx edit_tx finance_advice finance_query " +
            "help_other pay_due query_balance query_due query_expense set_budget settings_nav shopping_done transfer wallet_manage").split(' ')
    }
}
