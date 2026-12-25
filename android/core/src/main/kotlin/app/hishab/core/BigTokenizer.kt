package app.hishab.core

import kotlinx.serialization.Serializable
import java.text.Normalizer

@Serializable private data class NormalizerData(val charMap: Map<String, String>, val unicodePairs: List<List<String>>, val doubleQuotes: List<String>, val singleQuotes: List<String>)

/** Native port of big-tokenizer.ts, including its ordered BanglaBERT normalizer data. */
class BigTokenizer(vocabulary: List<String>, normalizationJson: String) {
    private val vocab = vocabulary.withIndex().associate { it.value to it.index }
    private val data = ledgerJson.decodeFromString<NormalizerData>(normalizationJson)
    private val pairs = data.unicodePairs.associate { it[0] to it[1] }
    private val pairRegex = Regex(data.unicodePairs.joinToString("|") { it[0] })
    private val specials = listOf("[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]")
    fun normalize(input: String): String {
        var text = Normalizer.normalize(input, Normalizer.Form.NFC)
        data.doubleQuotes.forEach { text = text.replace(it, "\"") }; data.singleQuotes.forEach { text = text.replace(it, "'") }
        text = text.codePoints().toArray().joinToString("") { cp -> val c = String(Character.toChars(cp)); data.charMap[c] ?: c }
        text = pairRegex.replace(text) { m -> pairs[m.value] ?: (if (m.groups.size > 1) m.groups[1]?.value ?: "" else "") + "\u09cc" }
        return Normalizer.normalize(text, Normalizer.Form.NFKC).replace(Regex("[\\s\\p{Z}\\uFEFF]+"), " ")
    }
    private fun clean(text: String): String = text.codePoints().toArray().asSequence().mapNotNull { cp ->
        val type = Character.getType(cp)
        when {
            cp == 0 || cp == 0xfffd -> null
            cp in listOf(9, 10, 13) || Character.isSpaceChar(cp) -> " "
            type in listOf(Character.CONTROL.toInt(), Character.FORMAT.toInt(), Character.PRIVATE_USE.toInt(), Character.SURROGATE.toInt()) -> null
            else -> String(Character.toChars(cp))
        }
    }.joinToString("")
    private fun preTokenize(text: String): List<String> {
        val out = mutableListOf<String>(); val cur = StringBuilder()
        fun flush() { if (cur.isNotEmpty()) { out += cur.toString(); cur.clear() } }
        for (cp in text.codePoints().toArray()) {
            val type = Character.getType(cp)
            val punctuation = cp in 33..47 || cp in 58..64 || cp in 91..96 || cp in 123..126 || type in listOf(20, 21, 22, 23, 24, 29, 30)
            when { Character.isWhitespace(cp) || Character.isSpaceChar(cp) -> flush(); punctuation -> { flush(); out += String(Character.toChars(cp)) }; else -> cur.appendCodePoint(cp) }
        }
        flush(); return out
    }
    private fun wordPiece(word: String): List<Long> {
        val chars = word.codePoints().toArray().map { String(Character.toChars(it)) }
        if (chars.size > 100) return listOf(vocab.getValue("[UNK]").toLong())
        val ids = mutableListOf<Long>(); var start = 0
        while (start < chars.size) {
            var end = chars.size; var found: Int? = null
            while (start < end) {
                val sub = (if (start > 0) "##" else "") + chars.subList(start, end).joinToString("")
                found = vocab[sub]; if (found != null) break; end--
            }
            if (found == null) return listOf(vocab.getValue("[UNK]").toLong())
            ids += found.toLong(); start = end
        }
        return ids
    }
    fun encode(input: String): LongArray {
        var pieces = listOf(clean(normalize(input)))
        specials.forEach { sp -> pieces = pieces.flatMap { p ->
            if (p in specials) listOf(p) else p.split(sp).flatMapIndexed { i, s -> (if (i > 0) listOf(sp) else emptyList()) + if (s.isNotEmpty()) listOf(s) else emptyList() }
        } }
        val ids = mutableListOf(vocab.getValue("[CLS]").toLong())
        pieces.forEach { p -> if (p in specials) ids += vocab.getValue(p).toLong() else preTokenize(p).forEach { ids += wordPiece(it) } }
        ids += vocab.getValue("[SEP]").toLong()
        return (if (ids.size > 64) ids.take(63) + vocab.getValue("[SEP]").toLong() else ids).toLongArray()
    }
}