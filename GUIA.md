# Guía para replicar el formulario por voz con acelerómetro

La app muestra un formulario con 5 campos: nombre, apellido paterno, apellido materno, teléfono y correo.
Cuando sacudes el celular, el **acelerómetro** lo detecta y se enciende el **micrófono**.
Lo que dictas se guarda en el campo que toca y luego la app pasa sola al siguiente.

- Librería para el sensor: `expo-sensors` (acelerómetro)
- Librería para la voz: `expo-speech-recognition` (convierte voz a texto)
- Versión de Expo usada: **SDK 58** (`expo ~58.1.4`)

> ⚠️ **No funciona en Expo Go.** `expo-speech-recognition` trae código nativo, así que necesitas un
> *development build*: `npx expo run:android` (con Android Studio o un celular conectado por USB) o
> `npx eas-cli@latest build --profile development`.

---

## 1. Requisitos en la computadora

| Herramienta | Para qué |
|---|---|
| Node.js (versión LTS) | Ejecuta Expo y npm |
| Git | Control de versiones (opcional) |
| Android Studio + Android SDK | Compila la app para Android con `expo run:android` |
| JDK 17 (incluido en Android Studio) | Lo pide Gradle para compilar |
| Un celular Android con *Depuración USB* activada, o un emulador | Para probar. El emulador **no sirve para sacudir**: usa un celular real |

Para iOS se necesita una Mac con Xcode (`npx expo run:ios`), o compilar en la nube con EAS.

---

## 2. Crear el proyecto

```powershell
npx create-expo-app@latest MiProyecto
```

```powershell
cd MiProyecto
```

Opcional: borrar el contenido de ejemplo de la plantilla (pantalla "explore", tabs, componentes themed…):

```powershell
npm run reset-project
```

Así quedó este proyecto: solo con `src/app/index.tsx` como pantalla.

---

## 3. Instalar las librerías

Usa siempre `npx expo install` (no `npm install`), porque elige versiones compatibles con tu SDK:

```powershell
npx expo install expo-sensors
```

```powershell
npx expo install expo-speech-recognition
```

Todo lo demás (`expo-router`, `react-native`, etc.) ya viene con la plantilla.

---

## 4. Configurar `app.json`

Hay que agregar tres cosas dentro de `"expo"`: los permisos de iOS, el permiso de micrófono y el
nombre de paquete de Android, y el plugin de `expo-speech-recognition`.

```jsonc
{
  "expo": {
    "name": "MiProyecto",
    "slug": "MiProyecto",
    "scheme": "miproyecto",
    // ...lo que ya tenía la plantilla...

    "ios": {
      "icon": "./assets/expo.icon",
      // NUEVO: textos que iOS muestra al pedir permiso
      "infoPlist": {
        "NSSpeechRecognitionUsageDescription": "Se usa el reconocimiento de voz para llenar los campos",
        "NSMicrophoneUsageDescription": "Se usa el micrófono para dictar el formulario"
      }
    },

    "android": {
      // ...adaptiveIcon de la plantilla...
      "predictiveBackGestureEnabled": false,
      // NUEVO: permiso de micrófono y nombre del paquete
      "permissions": ["android.permission.RECORD_AUDIO"],
      "package": "com.tunombre.miproyecto"
    },

    "plugins": [
      "expo-router",
      // ...expo-splash-screen de la plantilla...

      // NUEVO: plugin de reconocimiento de voz
      [
        "expo-speech-recognition",
        {
          "microphonePermission": "Se usa el micrófono para dictar el formulario",
          "speechRecognitionPermission": "Se usa el reconocimiento de voz para llenar los campos"
        }
      ]
    ]
  }
}
```

> El comentario `//` es solo para explicar; en el `app.json` real no se permiten comentarios.

El acelerómetro **no** necesita permisos en Android.

---

## 5. Cambiar los scripts de `package.json`

Para que `npm run android` compile la app nativa en vez de abrir Expo Go:

```json
"scripts": {
  "start": "expo start",
  "android": "expo run:android",
  "ios": "expo run:ios",
  "web": "expo start --web",
  "lint": "expo lint"
}
```

---

## 6. Estructura de archivos

```
src/
├── app/
│   └── index.tsx              ← pantalla del formulario (única ruta)
└── estilos/
    └── Estilos_formulario.js  ← estilos
```

> 💡 En este proyecto los estilos están en `src/app/Estilos/`. Funciona, pero Expo Router trata
> **todo** lo que está dentro de `src/app/` como una pantalla. En el proyecto nuevo es mejor ponerlos
> fuera, en `src/estilos/`, y cambiar el import a `"../estilos/Estilos_formulario"`.

---

## 7. Código: estilos

`src/estilos/Estilos_formulario.js`

```js
import { StyleSheet } from "react-native";

export const estilosFormulario = StyleSheet.create({
  principal: {
    marginTop: 40,
    marginHorizontal: 15,
    flex: 1,
  },
  textoTitulo: {
    textAlign: "center",
    color: "purple",
    fontWeight: "bold",
    marginBottom: 20,
    fontSize: 20,
  },
  inputNombre: {
    borderColor: "#D8B4FE",
    borderWidth: 1,
    borderRadius: 10,
    marginBottom: 15,
  },
  botonEnviar: {
    marginTop: 20,
    backgroundColor: "purple",
    borderRadius: 10,
    justifyContent: "center",
    width: 100,
    padding: 10,
    alignItems: "center",
  },
  textoEnviar: {
    color: "white",
    fontWeight: "bold",
  },
});
```

---

## 8. Código: pantalla del formulario

`src/app/index.tsx`

```tsx
import { Accelerometer } from "expo-sensors";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { useEffect, useRef, useState } from "react";
import { Alert, Text, TextInput, TouchableOpacity, View } from "react-native";
import { estilosFormulario as estilos } from "../estilos/Estilos_formulario";

// ------------------------------------------------------------
// VALORES QUE PUEDES AJUSTAR
// ------------------------------------------------------------
const FUERZA_SACUDIDA = 1.8; // Si se activa solo, súbelo. Si cuesta activarlo, bájalo.
const TIEMPO_ENTRE_SACUDIDAS = 800; // Milisegundos. Evita que una sola sacudida cuente dos veces.
const TIEMPO_DOBLE_SACUDIDA = 2500; // Milisegundos. Tiempo máximo entre las dos sacudidas para reiniciar.
const TIEMPO_ENTRE_CAMPOS = 600; // Milisegundos antes de escuchar el siguiente campo.

// Nombres de los campos en el orden en que se van a dictar
// 0 = Nombre, 1 = Apellido paterno, 2 = Apellido materno, 3 = Teléfono, 4 = Correo
const NOMBRES_CAMPOS = [
  "Nombre",
  "Apellido paterno",
  "Apellido materno",
  "Teléfono",
  "Correo electrónico",
];
const TOTAL_CAMPOS = 5;

// ------------------------------------------------------------
// FUNCIONES PARA LIMPIAR LO QUE SE DICTÓ
// ------------------------------------------------------------

// Nombre y apellidos: pone la primera letra en mayúscula
function limpiarNombre(texto: string) {
  let limpio = texto.trim();
  let primeraLetra = limpio.charAt(0).toUpperCase();
  let resto = limpio.slice(1);
  return primeraLetra + resto;
}

// Teléfono: deja solo los números
function limpiarTelefono(texto: string) {
  return texto.replace(/\D/g, "");
}

// Correo: cambia las palabras dictadas por sus símbolos
// Ejemplo: "ana arroba gmail punto com" -> "ana@gmail.com"
function limpiarCorreo(texto: string) {
  let correo = texto.trim().toLowerCase();
  correo = correo.replace(/\s*arroba\s*/g, "@");
  correo = correo.replace(/\s*punto\s*/g, ".");
  correo = correo.replace(/\s*gui[oó]n bajo\s*/g, "_");
  correo = correo.replace(/\s*gui[oó]n\s*/g, "-");
  correo = correo.replace(/\s+/g, ""); // quita los espacios que sobren
  return correo;
}

// ------------------------------------------------------------
// PANTALLA DEL FORMULARIO
// ------------------------------------------------------------
export default function FormularioAcelerometro() {
  // Un estado para cada campo del formulario
  const [nombre, setNombre] = useState("");
  const [apellidoPaterno, setApellidoPaterno] = useState("");
  const [apellidoMaterno, setApellidoMaterno] = useState("");
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");

  // Estados para mostrar en pantalla qué está pasando
  const [campoActual, setCampoActual] = useState(0); // número del campo que toca dictar
  const [escuchando, setEscuchando] = useState(false); // true mientras el micrófono está encendido
  const [loQueVaEntendiendo, setLoQueVaEntendiendo] = useState("");

  // ¿Por qué useRef?
  // El acelerómetro y el micrófono "se quedan" con los valores del principio.
  // Con useRef siempre leen el valor más reciente.
  // Por eso cada dato importante se guarda en los dos: en el estado (para la pantalla)
  // y en la ref (para los listeners).
  const campoActualRef = useRef(0);
  const modoDictadoRef = useRef(false); // true = al terminar un campo, sigue con el siguiente
  const escuchandoRef = useRef(false);
  const ultimaSacudidaRef = useRef(0);

  // Guarda el texto en el campo que corresponde según su número
  function guardarEnCampo(numeroCampo: number, texto: string) {
    if (numeroCampo === 0) {
      setNombre(limpiarNombre(texto));
    } else if (numeroCampo === 1) {
      setApellidoPaterno(limpiarNombre(texto));
    } else if (numeroCampo === 2) {
      setApellidoMaterno(limpiarNombre(texto));
    } else if (numeroCampo === 3) {
      setTelefono(limpiarTelefono(texto));
    } else if (numeroCampo === 4) {
      setCorreo(limpiarCorreo(texto));
    }
  }

  // Cambia al campo indicado (en la ref y en el estado)
  function cambiarCampo(numeroCampo: number) {
    campoActualRef.current = numeroCampo;
    setCampoActual(numeroCampo);
  }

  // Enciende el micrófono para el campo que toca
  function encenderMicrofono() {
    escuchandoRef.current = true;
    setEscuchando(true);
    setLoQueVaEntendiendo("");

    ExpoSpeechRecognitionModule.start({
      lang: "es-MX",
      interimResults: true, // muestra lo que va entendiendo mientras hablas
      continuous: false, // se apaga solo cuando dejas de hablar
    });
  }

  // Se llama cuando sacudes el celular
  async function iniciarDictado() {
    // Si el micrófono ya está encendido, no hace nada
    if (escuchandoRef.current === true) {
      return;
    }

    // Si ya se llenaron todos los campos, empieza otra vez desde el primero
    if (campoActualRef.current >= TOTAL_CAMPOS) {
      cambiarCampo(0);
    }

    // Pide permiso para usar el micrófono
    const permiso = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (permiso.granted === false) {
      Alert.alert(
        "Permiso necesario",
        "Activa el micrófono para dictar el formulario.",
      );
      return;
    }

    modoDictadoRef.current = true;
    encenderMicrofono();
  }

  // Decide qué hacer con cada sacudida
  function revisarSacudida(tiempoDesdeUltima: number) {
    // Si el formulario NO está completo, basta una sacudida
    if (campoActualRef.current < TOTAL_CAMPOS) {
      iniciarDictado();
      return;
    }

    // Si el formulario YA está completo, solo vuelve a empezar
    // con dos sacudidas seguidas.
    if (tiempoDesdeUltima < TIEMPO_DOBLE_SACUDIDA) {
      iniciarDictado();
    }
  }

  // EVENTO 1: el micrófono entendió algo
  useSpeechRecognitionEvent("result", (evento) => {
    let texto = "";
    if (evento.results[0]) {
      texto = evento.results[0].transcript;
    }

    // Si todavía no termina de hablar, solo lo muestra en pantalla
    if (evento.isFinal === false) {
      setLoQueVaEntendiendo(texto);
      return;
    }

    // Ya terminó de hablar: guarda el texto y pasa al siguiente campo
    if (campoActualRef.current < TOTAL_CAMPOS) {
      guardarEnCampo(campoActualRef.current, texto);
      cambiarCampo(campoActualRef.current + 1);
    }
  });

  // EVENTO 2: el micrófono se apagó
  useSpeechRecognitionEvent("end", () => {
    escuchandoRef.current = false;
    setEscuchando(false);
    setLoQueVaEntendiendo("");

    // Si todavía quedan campos, espera un momento y escucha el siguiente
    if (
      modoDictadoRef.current === true &&
      campoActualRef.current < TOTAL_CAMPOS
    ) {
      setTimeout(encenderMicrofono, TIEMPO_ENTRE_CAMPOS);
    } else {
      modoDictadoRef.current = false;
    }
  });

  // EVENTO 3: hubo un error (por ejemplo, no se escuchó nada)
  // Se queda en el mismo campo para que vuelvas a sacudir
  useSpeechRecognitionEvent("error", (evento) => {
    modoDictadoRef.current = false;
    if (evento.error !== "aborted") {
      Alert.alert(
        "No te escuché",
        "Sacude el celular otra vez para dictar este campo.",
      );
    }
  });

  // ACELERÓMETRO: revisa cada 100 ms si el celular se sacudió
  useEffect(() => {
    Accelerometer.setUpdateInterval(100);

    const suscripcion = Accelerometer.addListener((datos) => {
      // Calcula qué tan fuerte se movió el celular
      const fuerza = Math.sqrt(
        datos.x * datos.x + datos.y * datos.y + datos.z * datos.z,
      );
      const ahora = Date.now();
      const tiempoDesdeUltima = ahora - ultimaSacudidaRef.current;

      if (
        fuerza > FUERZA_SACUDIDA &&
        tiempoDesdeUltima > TIEMPO_ENTRE_SACUDIDAS
      ) {
        ultimaSacudidaRef.current = ahora;
        revisarSacudida(tiempoDesdeUltima);
      }
    });

    // Al salir de la pantalla: apaga el acelerómetro y el micrófono
    return () => {
      suscripcion.remove();
      ExpoSpeechRecognitionModule.abort();
    };
  }, []);

  // Texto de ayuda que se muestra arriba del formulario
  let mensaje = "";
  if (escuchando === true) {
    mensaje =
      "🎤 Escuchando: " +
      NOMBRES_CAMPOS[campoActual] +
      "… " +
      loQueVaEntendiendo;
  } else if (campoActual < TOTAL_CAMPOS) {
    mensaje = "Sacude el celular para dictar: " + NOMBRES_CAMPOS[campoActual];
  } else {
    mensaje =
      "Formulario completo. Sacude dos veces seguidas para dictar de nuevo.";
  }

  // Pone el borde verde al campo que se está escuchando
  function estiloDelCampo(numeroCampo: number) {
    if (escuchando === true && campoActual === numeroCampo) {
      return [estilos.inputNombre, { borderColor: "#2e7d32", borderWidth: 2 }];
    }
    return estilos.inputNombre;
  }

  return (
    <View style={estilos.principal}>
      <Text style={estilos.textoTitulo}>FORMULARIO PARA ACELERÓMETRO</Text>

      <Text>{mensaje}</Text>

      {/* Campo 0: Nombre */}
      <Text>Nombre</Text>
      <TextInput
        style={estiloDelCampo(0)}
        value={nombre}
        onChangeText={setNombre}
        autoCapitalize="words"
      />

      {/* Campo 1: Apellido paterno */}
      <Text>Apellido paterno</Text>
      <TextInput
        style={estiloDelCampo(1)}
        value={apellidoPaterno}
        onChangeText={setApellidoPaterno}
        autoCapitalize="words"
      />

      {/* Campo 2: Apellido materno */}
      <Text>Apellido materno</Text>
      <TextInput
        style={estiloDelCampo(2)}
        value={apellidoMaterno}
        onChangeText={setApellidoMaterno}
        autoCapitalize="words"
      />

      {/* Campo 3: Teléfono */}
      <Text>Teléfono</Text>
      <TextInput
        style={estiloDelCampo(3)}
        value={telefono}
        onChangeText={setTelefono}
        keyboardType="phone-pad"
      />

      {/* Campo 4: Correo */}
      <Text>Correo electrónico</Text>
      <TextInput
        style={estiloDelCampo(4)}
        value={correo}
        onChangeText={setCorreo}
        keyboardType="email-address"
        autoCapitalize="none"
      />

      <TouchableOpacity style={estilos.botonEnviar}>
        <Text style={estilos.textoEnviar}>Enviar</Text>
      </TouchableOpacity>
    </View>
  );
}
```

---

## 9. Compilar y ejecutar

1. Conecta el celular por USB (con *Depuración USB* activada) o abre un emulador.
2. Compila e instala la app (la primera vez tarda varios minutos; crea la carpeta `android/`):

```powershell
npx expo run:android
```

3. Las siguientes veces, si solo cambias código JavaScript/TypeScript, basta con:

```powershell
npx expo start
```

y abrir la app ya instalada en el celular (no Expo Go).

> Vuelve a correr `npx expo run:android` cada vez que instales una librería nativa nueva o cambies
> `app.json` (permisos, plugins, paquete).

**No edites la carpeta `android/` a mano**: se genera a partir de `app.json`. Si la configuración
no se aplica, regenera con:

```powershell
npx expo prebuild --clean
```

---

## 10. Revisar antes de entregar

```powershell
npx expo lint
```

```powershell
npx tsc --noEmit
```

```powershell
npx expo-doctor
```

---

## 11. Cómo se usa la app

1. Abre la app y sacude el celular → la primera vez pide permiso de micrófono: acéptalo.
2. Dicta el **nombre**. Al dejar de hablar se guarda y empieza a escuchar el siguiente campo solo.
3. Sigue con apellido paterno, apellido materno, teléfono y correo.
   - Teléfono: dicta los números; se borra todo lo que no sea dígito.
   - Correo: di *"ana arroba gmail punto com"* → `ana@gmail.com`
     (también entiende *guion* `-` y *guion bajo* `_`).
4. Si no te escucha, sale un aviso y se queda en ese campo: vuelve a sacudir.
5. Con el formulario completo, **sacude dos veces seguidas** (en menos de 2.5 s) para volver a empezar.

## 12. Problemas comunes

| Problema | Solución |
|---|---|
| `Cannot find native module 'ExpoSpeechRecognition'` | Estás en Expo Go. Usa `npx expo run:android` |
| Se activa solo al caminar | Sube `FUERZA_SACUDIDA` (ej. 2.2) |
| Cuesta trabajo activarlo | Baja `FUERZA_SACUDIDA` (ej. 1.5) |
| Una sacudida cuenta doble | Sube `TIEMPO_ENTRE_SACUDIDAS` |
| No reconoce el español | Revisa que el celular tenga instalado el reconocimiento de voz de Google y el idioma español |
| Los permisos nuevos no aparecen | Desinstala la app y corre de nuevo `npx expo run:android` |
