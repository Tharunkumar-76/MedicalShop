# Preserve runtime annotations and generic signatures used by native SDKs.
-keepattributes Signature
-keepattributes *Annotation*
-keepattributes InnerClasses,EnclosingMethod

# React Native Firebase bridge modules.
-keep class io.invertase.firebase.** { *; }
-dontwarn io.invertase.firebase.**

# Firebase and Google Play Services publish consumer rules. These explicit
# registrar rules protect reflection-based component discovery.
-keep class com.google.firebase.components.ComponentRegistrar { *; }
-keepnames class * implements com.google.firebase.components.ComponentRegistrar
-dontwarn com.google.firebase.**

# ML Kit text recognition and its dynamically discovered registrars.
-keep class com.google.mlkit.common.internal.** { *; }
-keep class com.google.mlkit.vision.text.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_text_common.** { *; }
-dontwarn com.google.mlkit.**

# Vision Camera 5 and Nitro hybrid objects use generated JNI bindings.
-keep class com.margelo.nitro.** { *; }
-keep class com.margelo.nitro.camera.** { *; }
-dontwarn com.margelo.nitro.**

# Environment config and temporary-file native modules.
-keep class com.lugg.RNCConfig.** { *; }
-keep class com.alpha0010.fs.** { *; }
