package app.hishab.core

import org.junit.Assert.*
import org.junit.Test
import java.io.File

/** The big ONNX model really runs, and answers as the web implementation does. */
class ModelTest {
    private val dir = generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, "public/model") }.first { it.isDirectory }

    @Test fun tokenizerAndModelMatchWeb() {
        val cases = (Json.parse(javaClass.getResourceAsStream("/model-golden.json")!!.readBytes().toString(Charsets.UTF_8)) as List<*>).map { it as Map<*, *> }
        BigModel(File(dir, "model_int8.onnx").readBytes(), File(dir, "vocab.json").readText()).use { m ->
            var drift = 0.0
            for (c in cases) {
                val t = c["t"] as String
                assertEquals("ids of '$t'", (c["ids"] as List<*>).map { (it as Long).toInt() }, m.tokenizer.encode(t).toList())
                val x = m.logits(t)
                assertEquals(BigModel.LABELS.size, x.size)
                assertEquals("best intent of '$t'", (c["best"] as Long).toInt(), x.indices.maxBy { x[it] })
                (c["logits"] as List<*>).forEachIndexed { i, w -> drift = maxOf(drift, Math.abs(x[i] - (w as String).toDouble())) }
            }
            println("largest logit difference from onnxruntime-web: $drift")
            // int8 arithmetic differs between CPUs (with and without VNNI), so the raw numbers are only reported;
            // the token ids and the chosen intent above must match exactly
        }
    }
}
