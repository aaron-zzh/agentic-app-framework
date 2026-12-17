package com.xuejiai.aaf.config;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.graphql.execution.RuntimeWiringConfigurer;

import graphql.GraphQLContext;
import graphql.execution.CoercedVariables;
import graphql.language.ArrayValue;
import graphql.language.BooleanValue;
import graphql.language.EnumValue;
import graphql.language.FloatValue;
import graphql.language.IntValue;
import graphql.language.NullValue;
import graphql.language.ObjectValue;
import graphql.language.StringValue;
import graphql.language.Value;
import graphql.language.VariableReference;
import graphql.schema.Coercing;
import graphql.schema.CoercingParseLiteralException;
import graphql.schema.GraphQLScalarType;

/**
 * GraphQL {@code JSON} 标量：任意 JSON 值（对象、数组、字符串、数字、布尔、null），供文档的 meta、content、layouts 等整段 JSON 传输。
 *
 * <p>项目未引入 graphql-java-extended-scalars，这里只实现所需的最小标量，不新增依赖。输出原样交给 Jackson 序列化；输入按 GraphQL 字面量逐层转为
 * Map、List 与标量。
 */
@Configuration(proxyBeanMethods = false)
public class GraphQlJsonScalarConfig {

    /** 标量定义，schema 中以 {@code scalar JSON} 声明。 */
    public static final GraphQLScalarType JSON =
            GraphQLScalarType.newScalar()
                    .name("JSON")
                    .description("任意 JSON 值")
                    .coercing(new JsonCoercing())
                    .build();

    @Bean
    public RuntimeWiringConfigurer jsonScalarConfigurer() {
        return wiringBuilder -> wiringBuilder.scalar(JSON);
    }

    /** JSON 值的输入输出转换。 */
    static final class JsonCoercing implements Coercing<Object, Object> {

        @Override
        public Object serialize(Object dataFetcherResult, GraphQLContext context, Locale locale) {
            return dataFetcherResult;
        }

        @Override
        public Object parseValue(Object input, GraphQLContext context, Locale locale) {
            return input;
        }

        @Override
        public Object parseLiteral(
                Value<?> input, CoercedVariables variables, GraphQLContext context, Locale locale) {
            return literal(input, variables);
        }

        private Object literal(Value<?> input, CoercedVariables variables) {
            return switch (input) {
                case NullValue ignored -> null;
                case StringValue s -> s.getValue();
                case BooleanValue b -> b.isValue();
                case IntValue i -> i.getValue();
                case FloatValue f -> f.getValue();
                case EnumValue e -> e.getName();
                case VariableReference v -> variables.get(v.getName());
                case ArrayValue a -> {
                    List<Object> list = new ArrayList<>(a.getValues().size());
                    for (var item : a.getValues()) {
                        list.add(literal(item, variables));
                    }
                    yield list;
                }
                case ObjectValue o -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    for (var field : o.getObjectFields()) {
                        map.put(field.getName(), literal(field.getValue(), variables));
                    }
                    yield map;
                }
                default ->
                        throw new CoercingParseLiteralException(
                                "无法解析为 JSON 的字面量: " + input.getClass().getSimpleName());
            };
        }
    }
}
