package com.xuejiai.aaf.framework.engine.knowledge.importer;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;

import com.xuejiai.aaf.common.util.JsonUtils;

import tools.jackson.databind.JsonNode;

/**
 * glTF 2.0 容器读取：GLB 头与数据块、内嵌缓冲区、访问器寻址与节点静止姿态变换（AAF-131）。
 *
 * <p>只读取导入器需要的数据：访问器按 accessor/bufferView/byteStride
 * 寻址，处理小端、归一化整数分量（KHR_mesh_quantization）与稀疏访问器；不解码网格顶点位置。 矩阵均为 glTF 约定的列主序 4×4。
 */
final class GltfModel {

    private static final int GLB_MAGIC = 0x46546C67;
    private static final int GLB_HEADER_LENGTH = 12;
    private static final int CHUNK_HEADER_LENGTH = 8;
    private static final int CHUNK_JSON = 0x4E4F534A;
    private static final int CHUNK_BIN = 0x004E4942;

    private static final int BYTE = 5120;
    private static final int UNSIGNED_BYTE = 5121;
    private static final int SHORT = 5122;
    private static final int UNSIGNED_SHORT = 5123;
    private static final int UNSIGNED_INT = 5125;
    private static final int FLOAT = 5126;

    /** 单个访问器读取的分量上限（约 64 MB float），防止伪造 count 耗尽内存。 */
    private static final long MAX_ACCESSOR_VALUES = 16_000_000L;

    static final String EXTERNAL_RESOURCE_ERROR = "仅支持 GLB 或内嵌资源的 glTF";

    private final JsonNode root;
    private final List<ByteBuffer> buffers;
    private final Runnable guard;
    private final int[] parents;
    private final double[][] worlds;

    private GltfModel(JsonNode root, List<ByteBuffer> buffers, Runnable guard, int maxNodes)
            throws IOException {
        this.root = root;
        this.buffers = buffers;
        this.guard = guard;
        var nodes = root.path("nodes");
        if (nodes.size() > maxNodes) {
            throw new IOException("glTF 节点数 " + nodes.size() + " 超过安全限制 " + maxNodes);
        }
        this.parents = buildParents(nodes);
        this.worlds = buildWorlds(nodes, parents);
    }

    /**
     * 解析 GLB 或 .gltf 字节。
     *
     * @param binary true 为 GLB，false 为 JSON 形式的 .gltf
     * @param guard 解析超时检查，超时抛出非受检异常
     */
    static GltfModel parse(byte[] bytes, boolean binary, int maxNodes, Runnable guard)
            throws IOException {
        String json;
        ByteBuffer bin = null;
        if (binary) {
            var glb = readGlb(bytes);
            json = glb.json();
            bin = glb.bin();
        } else {
            json = decodeUtf8(bytes, 0, bytes.length);
        }
        JsonNode root;
        try {
            root = JsonUtils.readTreeStrict(json);
        } catch (IllegalArgumentException failure) {
            throw new IOException("glTF JSON 格式非法", failure);
        }
        if (root == null || !root.isObject()) {
            throw new IOException("glTF JSON 格式非法");
        }
        var version = root.path("asset").path("version");
        if (!version.isString() || !version.asString().startsWith("2.")) {
            throw new IOException("仅支持 glTF 2.0");
        }
        return new GltfModel(root, readBuffers(root, binary, bin), guard, maxNodes);
    }

    JsonNode root() {
        return root;
    }

    int nodeCount() {
        return parents.length;
    }

    /** 父节点下标，顶层节点为 -1。 */
    int parent(int node) {
        return parents[node];
    }

    /** 静止姿态下节点到模型根空间的变换。 */
    double[] world(int node) {
        return worlds[node];
    }

    /** 访问器元素数。 */
    int count(int accessor) throws IOException {
        return requireAccessor(accessor).path("count").asInt(0);
    }

    /** 访问器每个元素的分量数。 */
    int components(int accessor) throws IOException {
        return componentsOf(requireAccessor(accessor).path("type").asString(""));
    }

    JsonNode accessor(int accessor) throws IOException {
        return requireAccessor(accessor);
    }

    /** 读取访问器全部分量为 float：浮点原样返回，归一化整数换算到 [0,1] 或 [-1,1]，非归一化整数返回原值；稀疏访问器覆盖对应元素。 */
    float[] readFloats(int accessorIndex) throws IOException {
        guard.run();
        var accessor = requireAccessor(accessorIndex);
        var count = accessor.path("count").asInt(-1);
        var components = componentsOf(accessor.path("type").asString(""));
        var componentType = accessor.path("componentType").asInt(-1);
        var componentSize = componentSize(componentType);
        var normalized = accessor.path("normalized").asBoolean(false);
        if (count < 0 || (long) count * components > MAX_ACCESSOR_VALUES) {
            throw new IOException("glTF 访问器 count 非法或超过安全限制: " + accessorIndex);
        }
        var elementSize = components * componentSize;
        View view = null;
        var stride = elementSize;
        long offset = 0;
        if (accessor.has("bufferView")) {
            view = view(accessor.path("bufferView").asInt(-1));
            stride = view.stride() > 0 ? view.stride() : elementSize;
            offset = accessor.path("byteOffset").asLong(0);
            if (count > 0
                    && (offset < 0
                            || offset + (long) stride * (count - 1) + elementSize
                                    > view.length())) {
                throw new IOException("glTF 访问器越界: " + accessorIndex);
            }
        }
        var values = new float[count * components];
        if (view != null) {
            for (var element = 0; element < count; element++) {
                var base = view.offset() + (int) offset + element * stride;
                for (var component = 0; component < components; component++) {
                    values[element * components + component] =
                            read(
                                    view.buffer(),
                                    base + component * componentSize,
                                    componentType,
                                    normalized);
                }
            }
        }
        var sparse = accessor.path("sparse");
        if (sparse.isObject()) {
            applySparse(
                    accessorIndex, sparse, values, count, components, componentType, normalized);
        }
        return values;
    }

    private void applySparse(
            int accessorIndex,
            JsonNode sparse,
            float[] values,
            int count,
            int components,
            int componentType,
            boolean normalized)
            throws IOException {
        var sparseCount = sparse.path("count").asInt(-1);
        var indices = sparse.path("indices");
        var indexType = indices.path("componentType").asInt(-1);
        var indexSize = componentSize(indexType);
        var indexView = view(indices.path("bufferView").asInt(-1));
        long indexOffset = indices.path("byteOffset").asLong(0);
        var valueNode = sparse.path("values");
        var valueView = view(valueNode.path("bufferView").asInt(-1));
        long valueOffset = valueNode.path("byteOffset").asLong(0);
        var componentSize = componentSize(componentType);
        var elementSize = components * componentSize;
        if (sparseCount < 0
                || indexOffset < 0
                || valueOffset < 0
                || indexOffset + (long) indexSize * sparseCount > indexView.length()
                || valueOffset + (long) elementSize * sparseCount > valueView.length()) {
            throw new IOException("glTF 稀疏访问器越界: " + accessorIndex);
        }
        for (var item = 0; item < sparseCount; item++) {
            var target =
                    (int)
                            read(
                                    indexView.buffer(),
                                    indexView.offset() + (int) indexOffset + item * indexSize,
                                    indexType,
                                    false);
            if (target < 0 || target >= count) {
                throw new IOException("glTF 稀疏访问器下标越界: " + accessorIndex);
            }
            var base = valueView.offset() + (int) valueOffset + item * elementSize;
            for (var component = 0; component < components; component++) {
                values[target * components + component] =
                        read(
                                valueView.buffer(),
                                base + component * componentSize,
                                componentType,
                                normalized);
            }
        }
    }

    private JsonNode requireAccessor(int accessor) throws IOException {
        var accessors = root.path("accessors");
        if (accessor < 0 || accessor >= accessors.size()) {
            throw new IOException("glTF 访问器不存在: " + accessor);
        }
        return accessors.get(accessor);
    }

    private View view(int index) throws IOException {
        var views = root.path("bufferViews");
        if (index < 0 || index >= views.size()) {
            throw new IOException("glTF bufferView 不存在: " + index);
        }
        var view = views.get(index);
        var bufferIndex = view.path("buffer").asInt(-1);
        if (bufferIndex < 0 || bufferIndex >= buffers.size()) {
            throw new IOException("glTF 缓冲区不存在: " + bufferIndex);
        }
        var buffer = buffers.get(bufferIndex);
        long offset = view.path("byteOffset").asLong(0);
        long length = view.path("byteLength").asLong(-1);
        if (offset < 0 || length < 0 || offset + length > buffer.capacity()) {
            throw new IOException("glTF bufferView 越界: " + index);
        }
        return new View(buffer, (int) offset, (int) length, view.path("byteStride").asInt(0));
    }

    private static float read(
            ByteBuffer buffer, int position, int componentType, boolean normalized)
            throws IOException {
        return switch (componentType) {
            case FLOAT -> buffer.getFloat(position);
            case BYTE -> {
                var value = buffer.get(position);
                yield normalized ? Math.max(value / 127f, -1f) : value;
            }
            case UNSIGNED_BYTE -> {
                var value = Byte.toUnsignedInt(buffer.get(position));
                yield normalized ? value / 255f : value;
            }
            case SHORT -> {
                var value = buffer.getShort(position);
                yield normalized ? Math.max(value / 32767f, -1f) : value;
            }
            case UNSIGNED_SHORT -> {
                var value = Short.toUnsignedInt(buffer.getShort(position));
                yield normalized ? value / 65535f : value;
            }
            case UNSIGNED_INT -> Integer.toUnsignedLong(buffer.getInt(position));
            default -> throw new IOException("glTF 访问器分量类型不支持: " + componentType);
        };
    }

    private static int componentSize(int componentType) throws IOException {
        return switch (componentType) {
            case BYTE, UNSIGNED_BYTE -> 1;
            case SHORT, UNSIGNED_SHORT -> 2;
            case UNSIGNED_INT, FLOAT -> 4;
            default -> throw new IOException("glTF 访问器分量类型不支持: " + componentType);
        };
    }

    private static int componentsOf(String type) throws IOException {
        return switch (type) {
            case "SCALAR" -> 1;
            case "VEC2" -> 2;
            case "VEC3" -> 3;
            case "VEC4", "MAT2" -> 4;
            case "MAT3" -> 9;
            case "MAT4" -> 16;
            default -> throw new IOException("glTF 访问器类型不支持: " + type);
        };
    }

    // ---------- 容器与缓冲区 ----------

    private static Glb readGlb(byte[] bytes) throws IOException {
        if (bytes.length < GLB_HEADER_LENGTH + CHUNK_HEADER_LENGTH) {
            throw new IOException("GLB 文件头不完整");
        }
        var data = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        if (data.getInt(0) != GLB_MAGIC || data.getInt(4) != 2) {
            throw new IOException("GLB 文件头非法或版本不是 2");
        }
        var length = Integer.toUnsignedLong(data.getInt(8));
        if (length < GLB_HEADER_LENGTH + CHUNK_HEADER_LENGTH || length > bytes.length) {
            throw new IOException("GLB 长度字段非法");
        }
        var jsonLength = Integer.toUnsignedLong(data.getInt(GLB_HEADER_LENGTH));
        if (data.getInt(GLB_HEADER_LENGTH + 4) != CHUNK_JSON
                || GLB_HEADER_LENGTH + CHUNK_HEADER_LENGTH + jsonLength > length) {
            throw new IOException("GLB 缺少 JSON 数据块");
        }
        var jsonStart = GLB_HEADER_LENGTH + CHUNK_HEADER_LENGTH;
        var json = decodeUtf8(bytes, jsonStart, (int) jsonLength);
        ByteBuffer bin = null;
        long next = jsonStart + jsonLength;
        if (next + CHUNK_HEADER_LENGTH <= length) {
            var binLength = Integer.toUnsignedLong(data.getInt((int) next));
            var binType = data.getInt((int) next + 4);
            var binStart = next + CHUNK_HEADER_LENGTH;
            if (binType == CHUNK_BIN) {
                if (binStart + binLength > length) {
                    throw new IOException("GLB BIN 数据块越界");
                }
                bin =
                        ByteBuffer.wrap(bytes, (int) binStart, (int) binLength)
                                .slice()
                                .order(ByteOrder.LITTLE_ENDIAN);
            }
        }
        return new Glb(json, bin);
    }

    /** 先检查全部缓冲区都没有外部引用，再解码内嵌资源；GLB 的首个无 uri 缓冲区对应 BIN 数据块。 */
    private static List<ByteBuffer> readBuffers(JsonNode root, boolean binary, ByteBuffer bin)
            throws IOException {
        var declared = root.path("buffers");
        for (var buffer : declared) {
            var uri = buffer.path("uri");
            if (uri.isString() && !uri.asString().startsWith("data:")) {
                throw new IOException(EXTERNAL_RESOURCE_ERROR);
            }
        }
        var result = new ArrayList<ByteBuffer>(declared.size());
        for (var index = 0; index < declared.size(); index++) {
            var buffer = declared.get(index);
            var uri = buffer.path("uri");
            ByteBuffer data;
            if (uri.isString()) {
                data = decodeDataUri(uri.asString());
            } else if (binary && index == 0 && bin != null) {
                data = bin;
            } else {
                throw new IOException("glTF 缓冲区缺少数据: " + index);
            }
            var byteLength = buffer.path("byteLength").asLong(-1);
            if (byteLength < 0 || byteLength > data.capacity()) {
                throw new IOException("glTF 缓冲区长度非法: " + index);
            }
            result.add(data);
        }
        return List.copyOf(result);
    }

    private static ByteBuffer decodeDataUri(String uri) throws IOException {
        var marker = uri.indexOf(";base64,");
        if (marker < 0) {
            throw new IOException(EXTERNAL_RESOURCE_ERROR);
        }
        try {
            return ByteBuffer.wrap(Base64.getDecoder().decode(uri.substring(marker + 8)))
                    .order(ByteOrder.LITTLE_ENDIAN);
        } catch (IllegalArgumentException failure) {
            throw new IOException("glTF 内嵌资源不是合法的 base64", failure);
        }
    }

    private static String decodeUtf8(byte[] bytes, int offset, int length) throws IOException {
        try {
            return StandardCharsets.UTF_8
                    .newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes, offset, length))
                    .toString();
        } catch (CharacterCodingException failure) {
            throw new IOException("glTF JSON 不是合法的 UTF-8", failure);
        }
    }

    // ---------- 节点层级与变换 ----------

    private static int[] buildParents(JsonNode nodes) throws IOException {
        var parents = new int[nodes.size()];
        Arrays.fill(parents, -1);
        for (var index = 0; index < nodes.size(); index++) {
            for (var child : nodes.get(index).path("children")) {
                var childIndex = child.asInt(-1);
                if (childIndex < 0 || childIndex >= nodes.size() || childIndex == index) {
                    throw new IOException("glTF 子节点下标非法: " + childIndex);
                }
                if (parents[childIndex] >= 0) {
                    throw new IOException("glTF 节点存在多个父节点: " + childIndex);
                }
                parents[childIndex] = index;
            }
        }
        return parents;
    }

    private static double[][] buildWorlds(JsonNode nodes, int[] parents) throws IOException {
        var count = nodes.size();
        var children = new ArrayList<List<Integer>>(count);
        for (var index = 0; index < count; index++) {
            children.add(new ArrayList<>());
        }
        var stack = new ArrayDeque<Integer>();
        for (var index = 0; index < count; index++) {
            if (parents[index] >= 0) {
                children.get(parents[index]).add(index);
            } else {
                stack.push(index);
            }
        }
        var worlds = new double[count][];
        var visited = 0;
        while (!stack.isEmpty()) {
            var node = stack.pop();
            var local = localMatrix(nodes.get(node));
            worlds[node] = parents[node] < 0 ? local : multiply(worlds[parents[node]], local);
            visited++;
            children.get(node).forEach(stack::push);
        }
        if (visited != count) {
            throw new IOException("glTF 节点层级成环");
        }
        return worlds;
    }

    private static double[] localMatrix(JsonNode node) {
        var matrix = node.path("matrix");
        if (matrix.isArray() && matrix.size() == 16) {
            var result = new double[16];
            for (var index = 0; index < 16; index++) {
                result[index] = matrix.get(index).asDouble();
            }
            return result;
        }
        var t = vector(node.path("translation"), new double[] {0, 0, 0});
        var r = vector(node.path("rotation"), new double[] {0, 0, 0, 1});
        var s = vector(node.path("scale"), new double[] {1, 1, 1});
        double x = r[0], y = r[1], z = r[2], w = r[3];
        var result = new double[16];
        result[0] = (1 - 2 * (y * y + z * z)) * s[0];
        result[1] = 2 * (x * y + z * w) * s[0];
        result[2] = 2 * (x * z - y * w) * s[0];
        result[4] = 2 * (x * y - z * w) * s[1];
        result[5] = (1 - 2 * (x * x + z * z)) * s[1];
        result[6] = 2 * (y * z + x * w) * s[1];
        result[8] = 2 * (x * z + y * w) * s[2];
        result[9] = 2 * (y * z - x * w) * s[2];
        result[10] = (1 - 2 * (x * x + y * y)) * s[2];
        result[12] = t[0];
        result[13] = t[1];
        result[14] = t[2];
        result[15] = 1;
        return result;
    }

    private static double[] vector(JsonNode node, double[] defaults) {
        if (!node.isArray() || node.size() != defaults.length) {
            return defaults;
        }
        var result = new double[defaults.length];
        for (var index = 0; index < defaults.length; index++) {
            result[index] = node.get(index).asDouble();
        }
        return result;
    }

    static double[] multiply(double[] a, double[] b) {
        var result = new double[16];
        for (var column = 0; column < 4; column++) {
            for (var row = 0; row < 4; row++) {
                var sum = 0.0;
                for (var k = 0; k < 4; k++) {
                    sum += a[k * 4 + row] * b[column * 4 + k];
                }
                result[column * 4 + row] = sum;
            }
        }
        return result;
    }

    static double[] transformPoint(double[] m, double x, double y, double z) {
        return new double[] {
            m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14]
        };
    }

    static double[] transformVector(double[] m, double x, double y, double z) {
        return new double[] {
            m[0] * x + m[4] * y + m[8] * z,
            m[1] * x + m[5] * y + m[9] * z,
            m[2] * x + m[6] * y + m[10] * z
        };
    }

    private record Glb(String json, ByteBuffer bin) {}

    private record View(ByteBuffer buffer, int offset, int length, int stride) {}
}
