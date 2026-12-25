# Keep Kotlinx Serialization models for web-compatible schema v1 JSON backups
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.hishab.app.data.**$$serializer { *; }
-keepclassmembers class com.hishab.app.data.** {
    *** Companion;
}
-keepclasseswithmembers class com.hishab.app.data.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# Keep ONNX Runtime JNI bindings
-keep class ai.onnxruntime.** { *; }
